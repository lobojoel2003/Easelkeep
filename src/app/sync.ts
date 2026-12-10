import { useCallback, useEffect, useRef, useState } from 'react';
import type { Db } from '../db/db';
import type { Settings } from '../domain/settings';
import type { Platform, SyncReport, SyncStatus } from '../platform/types';

export interface SyncEngine {
  available: boolean;
  status: SyncStatus | null;
  busy: boolean;
  error: string | null;
  lastReport: SyncReport | null;
  refresh: () => Promise<SyncStatus | null>;
  push: (force?: boolean) => Promise<void>;
  pull: (force?: boolean) => Promise<void>;
}

const AUTO_DELAY_MS = 12_000;

/**
 * Keeps the library and the artist's sync folder in step: pulls on start
 * when only the folder changed, pushes a few seconds after local edits, and
 * stops to ask when both sides changed.
 */
export function useSyncEngine(
  db: Db,
  platform: Platform,
  settings: Settings,
  afterPull: () => Promise<void>,
): SyncEngine {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastReport, setLastReport] = useState<SyncReport | null>(null);
  const folder = settings.syncFolder;
  const api = platform.sync;
  const busyRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!api || !folder) {
      setStatus(null);
      return null;
    }
    try {
      const s = await api.status(folder, await db.revision());
      setStatus(s);
      setError(null);
      return s;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, [api, folder, db]);

  const run = useCallback(
    async (direction: 'push' | 'pull', force = false) => {
      if (!api || !folder || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      try {
        const revision = await db.revision();
        const report =
          direction === 'push'
            ? await api.push(folder, revision, force)
            : await api.pull(folder, revision, force);
        setLastReport(report);
        setError(null);
        if (direction === 'pull') {
          await db.migrate();
          await afterPull();
          db.notifyExternalChange();
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        busyRef.current = false;
        setBusy(false);
        await refresh();
      }
    },
    [api, folder, db, afterPull, refresh],
  );

  // On start (and when the folder changes): pull if only the folder moved on.
  useEffect(() => {
    if (!api || !folder) return;
    let cancelled = false;
    void (async () => {
      const s = await refresh();
      if (cancelled || !s || !settings.autoSync) return;
      if (s.state === 'remote_ahead') await run('pull');
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, folder]);

  // After local edits: push once things settle.
  useEffect(() => {
    if (!api || !folder || !settings.autoSync) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = db.subscribe(() => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const s = await refresh();
        if (s && (s.state === 'local_ahead' || s.state === 'empty')) await run('push');
      }, AUTO_DELAY_MS);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [api, folder, settings.autoSync, db, refresh, run]);

  return {
    available: Boolean(api),
    status,
    busy,
    error,
    lastReport,
    refresh,
    push: (force) => run('push', force),
    pull: (force) => run('pull', force),
  };
}
