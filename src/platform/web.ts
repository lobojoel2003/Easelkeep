import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { SqlJsDriver } from '../db/sqljs';
import { isPhotoName, type ImportedImage, type Platform, type PhotoSource } from './types';

const DISPLAY_EDGE = 2048;
const THUMB_EDGE = 560;

function fitSize(w: number, h: number, edge: number): [number, number] {
  const scale = Math.min(1, edge / Math.max(w, h));
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type = 'image/jpeg',
  quality = 0.86,
): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not encode image'))),
      type,
      quality,
    ),
  );
}

function draw(source: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  return canvas;
}

/** Median-cut palette, mirroring the Rust implementation used on desktop. */
export function paletteFromPixels(data: Uint8ClampedArray, count = 5): string[] {
  const pixels: [number, number, number][] = [];
  for (let i = 0; i < data.length; i += 4) pixels.push([data[i]!, data[i + 1]!, data[i + 2]!]);
  if (!pixels.length) return [];
  let boxes = [pixels];
  while (boxes.length < count * 3) {
    let best = -1;
    let bestScore = 0;
    let bestChannel = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      for (let c = 0; c < 3; c++) {
        let lo = 255;
        let hi = 0;
        for (const p of b) {
          lo = Math.min(lo, p[c]!);
          hi = Math.max(hi, p[c]!);
        }
        const score = (hi - lo) * b.length;
        if (score > bestScore) {
          bestScore = score;
          best = i;
          bestChannel = c;
        }
      }
    });
    if (best < 0) break;
    const box = boxes[best]!.slice().sort((a, b) => a[bestChannel]! - b[bestChannel]!);
    const mid = box.length >> 1;
    boxes = [...boxes.slice(0, best), ...boxes.slice(best + 1), box.slice(0, mid), box.slice(mid)];
  }
  const minPop = Math.ceil(pixels.length * 0.03);
  const colours = boxes
    .filter((b) => b.length >= minPop)
    .map((b) => {
      const sum = b.reduce((s, p) => [s[0]! + p[0], s[1]! + p[1], s[2]! + p[2]], [0, 0, 0]);
      return {
        c: sum.map((v) => Math.round(v / b.length)) as [number, number, number],
        n: b.length,
      };
    })
    .sort((a, b) => b.n - a.n);
  const picked: [number, number, number][] = [];
  for (const { c } of colours) {
    if (picked.every((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) > 28)) picked.push(c);
    if (picked.length === count) break;
  }
  return picked.map((c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`);
}

/**
 * The browser demo: an in-memory SQLite database (sql.js) and in-memory
 * files. Nothing leaves the page and everything resets on reload.
 */
export async function createWebPlatform(): Promise<
  Platform & { importSvg: (svg: string, name: string, key: string) => Promise<ImportedImage> }
> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const driver = await SqlJsDriver.create(SQL);
  const files = new Map<string, Blob>();
  const urls = new Map<string, string>();

  const put = (rel: string, blob: Blob) => {
    files.set(rel, blob);
    const old = urls.get(rel);
    if (old) URL.revokeObjectURL(old);
    urls.delete(rel);
  };

  async function importBitmap(
    bitmap: ImageBitmap | HTMLImageElement,
    name: string,
    size: number,
    original: Blob,
    key: string,
  ): Promise<ImportedImage> {
    const width = bitmap.width;
    const height = bitmap.height;
    const [dw, dh] = fitSize(width, height, DISPLAY_EDGE);
    const display = draw(bitmap, dw, dh);
    const [tw, th] = fitSize(width, height, THUMB_EDGE);
    const thumb = draw(display, tw, th);
    const small = draw(thumb, ...fitSize(tw, th, 96));
    const pixels = small.getContext('2d')!.getImageData(0, 0, small.width, small.height).data;
    const ext = (name.split('.').pop() ?? 'jpg').toLowerCase();
    const base = `images/${key}`;
    const result: ImportedImage = {
      original: `${base}/original.${ext}`,
      display: `${base}/display.jpg`,
      thumb: `${base}/thumb.jpg`,
      width,
      height,
      takenAt: null,
      camera: null,
      palette: paletteFromPixels(pixels),
      fileName: name,
      fileSize: size,
    };
    put(result.original, original);
    put(result.display, await canvasToBlob(display));
    put(result.thumb, await canvasToBlob(thumb, 'image/jpeg', 0.84));
    return result;
  }

  const platform: Platform & {
    importSvg: (svg: string, name: string, key: string) => Promise<ImportedImage>;
  } = {
    kind: 'demo',
    driver,
    async info() {
      return {
        kind: 'demo',
        version: __APP_VERSION__,
        build: __BUILD_NUMBER__,
        commit: __COMMIT__,
        platform: 'web',
        libraryPath: null,
        deviceName: 'This browser',
      };
    },
    pickPhotos() {
      return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.multiple = true;
        input.accept = 'image/*';
        input.style.display = 'none';
        const finish = (files: PhotoSource[]) => {
          input.remove();
          resolve(files);
        };
        input.addEventListener('change', () =>
          finish([...(input.files ?? [])].map((f) => ({ name: f.name, file: f }))),
        );
        input.addEventListener('cancel', () => finish([]));
        document.body.append(input);
        input.click();
      });
    },
    async importPhoto(source: PhotoSource, key: string) {
      if (!source.file) throw new Error('No file to import.');
      const bitmap = await createImageBitmap(source.file, { imageOrientation: 'from-image' });
      try {
        return await importBitmap(bitmap, source.name, source.file.size, source.file, key);
      } finally {
        bitmap.close();
      }
    },
    async importSvg(svg: string, name: string, key: string) {
      const blob = new Blob([svg], { type: 'image/svg+xml' });
      const url = URL.createObjectURL(blob);
      try {
        const img = new Image();
        img.decoding = 'async';
        img.src = url;
        await img.decode();
        return await importBitmap(img, name, blob.size, blob, key);
      } finally {
        URL.revokeObjectURL(url);
      }
    },
    imageUrl(rel) {
      if (!rel) return null;
      const blob = files.get(rel);
      if (!blob) return null;
      let url = urls.get(rel);
      if (!url) {
        url = URL.createObjectURL(blob);
        urls.set(rel, url);
      }
      return url;
    },
    async readFile(rel) {
      const blob = files.get(rel);
      return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
    },
    async writeFile(rel, bytes) {
      const type = rel.endsWith('.pdf')
        ? 'application/pdf'
        : rel.endsWith('.csv')
          ? 'text/csv'
          : 'application/octet-stream';
      put(rel, new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
    },
    async removePath(rel) {
      for (const key of [...files.keys()]) {
        if (key !== rel && !key.startsWith(`${rel}/`)) continue;
        const url = urls.get(key);
        if (url) URL.revokeObjectURL(url);
        urls.delete(key);
        files.delete(key);
      }
    },
    async openFile(rel) {
      const url = this.imageUrl(rel);
      if (!url) throw new Error('That file is not available in the demo.');
      const name = rel.split('/').pop() ?? 'document';
      if (rel.endsWith('.pdf')) {
        window.open(url, '_blank', 'noopener');
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
      }
    },
    async revealInFolder() {
      throw new Error(
        'In the desktop app this opens your library folder. The browser demo keeps files in memory.',
      );
    },
    async openExternal(url) {
      window.location.href = url;
    },
    onPhotoDrop(callback, onHover) {
      let depth = 0;
      const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
      const over = (e: DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
      };
      const enter = (e: DragEvent) => {
        if (!hasFiles(e)) return;
        depth++;
        onHover?.(true);
      };
      const leave = () => {
        depth = Math.max(0, depth - 1);
        if (depth === 0) onHover?.(false);
      };
      const drop = (e: DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth = 0;
        onHover?.(false);
        const sources = [...(e.dataTransfer?.files ?? [])]
          .filter((f) => f.type.startsWith('image/') || isPhotoName(f.name))
          .map((f) => ({ name: f.name, file: f }));
        if (sources.length) callback(sources);
      };
      window.addEventListener('dragover', over);
      window.addEventListener('dragenter', enter);
      window.addEventListener('dragleave', leave);
      window.addEventListener('drop', drop);
      return () => {
        window.removeEventListener('dragover', over);
        window.removeEventListener('dragenter', enter);
        window.removeEventListener('dragleave', leave);
        window.removeEventListener('drop', drop);
      };
    },
  };
  return platform;
}
