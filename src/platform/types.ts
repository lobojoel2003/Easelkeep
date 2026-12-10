import type { Driver } from '../db/driver';

export interface AppInfo {
  kind: 'desktop' | 'demo';
  version: string;
  build: string;
  commit: string;
  platform: string;
  libraryPath: string | null;
  deviceName: string;
}

export interface ImportedImage {
  original: string;
  display: string;
  thumb: string;
  width: number;
  height: number;
  takenAt: string | null;
  camera: string | null;
  palette: string[];
  fileName: string;
  fileSize: number;
}

/** A photo the artist picked or dropped: a path on desktop, a File in the browser. */
export interface PhotoSource {
  name: string;
  path?: string;
  file?: Blob;
}

export interface InboxFile {
  path: string;
  name: string;
}

export type SyncPhase = 'empty' | 'in_sync' | 'local_ahead' | 'remote_ahead' | 'conflict';

export interface SyncStatus {
  folder: string;
  state: SyncPhase;
  remote: { updatedAt: string; device: string; appVersion: string; revision: number } | null;
  lastSyncAt: string | null;
  localChanged: boolean;
  remoteChanged: boolean;
}

export interface SyncReport {
  direction: 'push' | 'pull';
  filesCopied: number;
  bytesCopied: number;
  at: string;
  backup: string | null;
}

export const PHOTO_EXTENSIONS = [
  'jpg',
  'jpeg',
  'png',
  'webp',
  'tif',
  'tiff',
  'bmp',
  'gif',
  'heic',
  'heif',
];

export function isPhotoName(name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return PHOTO_EXTENSIONS.includes(ext);
}

/**
 * Everything the UI needs from the outside world. The desktop build talks
 * to Rust; the browser demo keeps everything in memory.
 */
export interface Platform {
  kind: 'desktop' | 'demo';
  driver: Driver;
  info(): Promise<AppInfo>;
  pickPhotos(): Promise<PhotoSource[]>;
  importPhoto(source: PhotoSource, key: string): Promise<ImportedImage>;
  /** URL the webview can display for a library-relative path. */
  imageUrl(relativePath: string | null | undefined): string | null;
  readFile(relativePath: string): Promise<Uint8Array | null>;
  writeFile(relativePath: string, bytes: Uint8Array): Promise<void>;
  removePath(relativePath: string): Promise<void>;
  openFile(relativePath: string): Promise<void>;
  revealInFolder(relativePath?: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  onPhotoDrop(
    callback: (sources: PhotoSource[]) => void,
    onHover?: (hovering: boolean) => void,
  ): () => void;
  inbox?: {
    list(): Promise<InboxFile[]>;
    archive(path: string): Promise<void>;
  };
  library?: {
    choose(): Promise<AppInfo | null>;
    setDeviceName(name: string): Promise<AppInfo>;
  };
  sync?: {
    chooseFolder(): Promise<string | null>;
    status(folder: string, revision: number): Promise<SyncStatus>;
    push(folder: string, revision: number, force: boolean): Promise<SyncReport>;
    pull(folder: string, revision: number, force: boolean): Promise<SyncReport>;
  };
}
