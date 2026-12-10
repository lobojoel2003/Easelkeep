import { useEffect, useRef } from 'react';
import type { Db } from '../db/db';
import type { Settings } from '../domain/settings';
import type { Platform } from '../platform/types';
import { createWorksFromPhotos } from './photos';

const POLL_MS = 60_000;

/**
 * Watches the library's inbox/ folder. Save a photo there from your phone
 * (through iCloud, Dropbox, AirDrop…) and it becomes a new record.
 */
export function useInboxWatcher(
  db: Db,
  platform: Platform,
  settings: Settings,
  onImported: (count: number, failed: string[]) => void,
): void {
  const running = useRef(false);
  // Photos that could not be read stay in the inbox; don't retry them forever.
  const skipped = useRef(new Set<string>());
  const latest = useRef({ settings, onImported });
  latest.current = { settings, onImported };

  useEffect(() => {
    const inbox = platform.inbox;
    if (!inbox) return;
    const check = async () => {
      if (running.current) return;
      running.current = true;
      try {
        const files = (await inbox.list()).filter((f) => !skipped.current.has(f.path));
        if (!files.length) return;
        const results = await createWorksFromPhotos(
          { db, platform, settings: latest.current.settings },
          files.map((f) => ({ name: f.name, path: f.path })),
        );
        for (const [i, r] of results.entries()) {
          if (r.workId) await inbox.archive(files[i]!.path).catch(() => {});
          else skipped.current.add(files[i]!.path);
        }
        const ok = results.filter((r) => r.workId).length;
        const failed = results.filter((r) => r.error).map((r) => `${r.name}: ${r.error}`);
        if (ok || failed.length) latest.current.onImported(ok, failed);
      } catch {
        // The inbox is a convenience; never interrupt the artist over it.
      } finally {
        running.current = false;
      }
    };
    void check();
    const timer = setInterval(check, POLL_MS);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', check);
    };
  }, [db, platform]);
}
