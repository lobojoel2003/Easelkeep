import type { Db } from '../db/db';
import { guessFromFileName } from '../domain/photo';
import type { Settings } from '../domain/settings';
import { token, uid } from '../domain/util';
import { createWork } from '../domain/works';
import type { ImportedImage, Platform, PhotoSource } from '../platform/types';

export interface PhotoResult {
  name: string;
  workId?: string;
  error?: string;
}

function imageFields(img: ImportedImage) {
  return {
    original: img.original,
    display: img.display,
    thumb: img.thumb,
    width: img.width,
    height: img.height,
    takenAt: img.takenAt,
    camera: img.camera,
    palette: img.palette,
  };
}

/**
 * Photograph a piece, and Easelkeep starts the record: one new work per
 * photo, with what the file name and the camera can tell us filled in and
 * the work flagged for a quick review.
 */
export async function createWorksFromPhotos(
  ctx: { db: Db; platform: Platform; settings: Settings },
  sources: PhotoSource[],
  onProgress?: (done: number, total: number) => void,
): Promise<PhotoResult[]> {
  const results: PhotoResult[] = [];
  let done = 0;
  for (const source of sources) {
    try {
      const folder = `${uid().slice(0, 8)}${token(4)}`;
      const img = await ctx.platform.importPhoto(source, folder);
      const guess = guessFromFileName(source.name, img.takenAt);
      const workId = await createWork(
        ctx.db,
        {
          title: guess.title,
          category: guess.category,
          medium: guess.medium,
          height: guess.height,
          width: guess.width,
          depth: guess.depth,
          unit: guess.unit ?? ctx.settings.unit,
          year: guess.year ?? new Date().getFullYear(),
          editionSize: guess.editionSize,
          price: guess.price,
          needsReview: true,
          sourceFile: source.name,
          notes: img.camera ? `Photographed with ${img.camera}.` : null,
        },
        {
          prefix: ctx.settings.inventoryPrefix,
          image: imageFields(img),
          currency: ctx.settings.currency,
        },
      );
      results.push({ name: source.name, workId });
    } catch (e) {
      results.push({ name: source.name, error: e instanceof Error ? e.message : String(e) });
    }
    onProgress?.(++done, sources.length);
  }
  return results;
}

export { imageFields };
