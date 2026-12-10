import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { open } from '@tauri-apps/plugin-dialog';
import type { Driver, RawRow, Stmt } from '../db/driver';
import {
  PHOTO_EXTENSIONS,
  isPhotoName,
  type AppInfo,
  type ImportedImage,
  type InboxFile,
  type Platform,
  type PhotoSource,
  type SyncReport,
  type SyncStatus,
} from './types';

interface RustInfo {
  version: string;
  build: string;
  commit: string;
  platform: string;
  libraryPath: string | null;
  deviceName: string;
  pathSeparator: string;
}

const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;

class TauriDriver implements Driver {
  query(sql: string, params: unknown[]): Promise<RawRow[]> {
    return invoke<RawRow[]>('db_query', { sql, params });
  }
  batch(statements: Stmt[]): Promise<{ changes: number }> {
    return invoke<{ changes: number }>('db_batch', {
      statements: statements.map((s) => ({ sql: s.sql, params: s.params ?? [] })),
    });
  }
}

export async function createTauriPlatform(): Promise<Platform> {
  let rust = await invoke<RustInfo>('open_library', { path: null });
  const toInfo = (r: RustInfo): AppInfo => ({
    kind: 'desktop',
    version: r.version,
    build: r.build,
    commit: r.commit,
    platform: r.platform,
    libraryPath: r.libraryPath,
    deviceName: r.deviceName,
  });
  const abs = (rel: string) => {
    const root = rust.libraryPath ?? '';
    return `${root}${rust.pathSeparator}${rel.split('/').join(rust.pathSeparator)}`;
  };
  const urlCache = new Map<string, string>();

  return {
    kind: 'desktop',
    driver: new TauriDriver(),
    async info() {
      return toInfo(rust);
    },
    async pickPhotos() {
      const picked = await open({
        multiple: true,
        directory: false,
        title: 'Add photos of your work',
        filters: [{ name: 'Photos', extensions: PHOTO_EXTENSIONS }],
      });
      const paths = Array.isArray(picked) ? picked : picked ? [picked] : [];
      return paths.map((path) => ({ name: baseName(path), path }));
    },
    importPhoto(source: PhotoSource, key: string) {
      if (!source.path) throw new Error('Desktop import needs a file path.');
      return invoke<ImportedImage>('import_image', { path: source.path, key });
    },
    imageUrl(rel) {
      if (!rel) return null;
      let url = urlCache.get(rel);
      if (!url) {
        url = convertFileSrc(abs(rel));
        urlCache.set(rel, url);
      }
      return url;
    },
    async readFile(rel) {
      try {
        const res = await fetch(convertFileSrc(abs(rel)));
        if (!res.ok) return null;
        return new Uint8Array(await res.arrayBuffer());
      } catch {
        return null;
      }
    },
    async writeFile(rel, bytes) {
      await invoke('write_library_file', bytes, { headers: { 'x-path': encodeURIComponent(rel) } });
    },
    async removePath(rel) {
      urlCache.delete(rel);
      await invoke('remove_library_path', { path: rel });
    },
    async openFile(rel) {
      await invoke('open_library_file', { path: rel });
    },
    async revealInFolder(rel) {
      await invoke('reveal_library_path', { path: rel ?? null });
    },
    async openExternal(url) {
      await invoke('open_external', { url });
    },
    onPhotoDrop(callback, onHover) {
      let stop: (() => void) | undefined;
      let cancelled = false;
      void getCurrentWebview()
        .onDragDropEvent((event) => {
          const p = event.payload;
          if (p.type === 'enter' || p.type === 'over') onHover?.(true);
          else if (p.type === 'leave') onHover?.(false);
          else if (p.type === 'drop') {
            onHover?.(false);
            const sources = p.paths
              .filter(isPhotoName)
              .map((path) => ({ name: baseName(path), path }));
            if (sources.length) callback(sources);
          }
        })
        .then((unlisten) => {
          if (cancelled) unlisten();
          else stop = unlisten;
        });
      return () => {
        cancelled = true;
        stop?.();
      };
    },
    inbox: {
      list: () => invoke<InboxFile[]>('inbox_list'),
      archive: (path) => invoke('inbox_archive', { path }),
    },
    library: {
      async choose() {
        const dir = await open({
          directory: true,
          multiple: false,
          title: 'Choose or create an Easelkeep library folder',
        });
        if (!dir || Array.isArray(dir)) return null;
        rust = await invoke<RustInfo>('open_library', { path: dir });
        urlCache.clear();
        return toInfo(rust);
      },
      async setDeviceName(name) {
        rust = await invoke<RustInfo>('set_device_name', { name });
        return toInfo(rust);
      },
    },
    sync: {
      async chooseFolder() {
        const dir = await open({
          directory: true,
          multiple: false,
          title: 'Choose a folder you sync (Dropbox, iCloud Drive, OneDrive…)',
        });
        return dir && !Array.isArray(dir) ? dir : null;
      },
      status: (folder, revision) => invoke<SyncStatus>('sync_status', { folder, revision }),
      push: (folder, revision, force) =>
        invoke<SyncReport>('sync_push', { folder, revision, force }),
      pull: async (folder, revision, force) => {
        const report = await invoke<SyncReport>('sync_pull', { folder, revision, force });
        urlCache.clear();
        return report;
      },
    },
  };
}
