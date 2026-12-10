import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Db } from '../db/db';
import type { Settings } from '../domain/settings';
import type { AppInfo, Platform } from '../platform/types';

export type ToastKind = 'ok' | 'error' | 'info';
export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
  action?: { label: string; run: () => void };
}

export interface AppCtx {
  db: Db;
  platform: Platform;
  info: AppInfo;
  setInfo: (info: AppInfo) => void;
  settings: Settings;
  reloadSettings: () => Promise<void>;
  toast: (message: string, kind?: ToastKind, action?: Toast['action']) => void;
  /** Runs an action, turning thrown errors into a toast. */
  attempt: <T>(fn: () => Promise<T>, success?: string) => Promise<T | undefined>;
  openDialog: (render: (close: () => void) => ReactNode) => void;
}

export const AppContext = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp outside provider');
  return ctx;
}

/**
 * Loads data and re-runs whenever anything in the database changes. Every
 * screen reads through this, so the UI never shows stale numbers.
 */
export function useLive<T>(
  load: (db: Db) => Promise<T>,
  deps: unknown[] = [],
): {
  data: T | undefined;
  error: Error | null;
  loading: boolean;
} {
  const { db } = useApp();
  const [state, setState] = useState<{
    data: T | undefined;
    error: Error | null;
    loading: boolean;
  }>({
    data: undefined,
    error: null,
    loading: true,
  });
  const loadRef = useRef(load);
  loadRef.current = load;
  const run = useCallback(() => {
    let cancelled = false;
    loadRef
      .current(db)
      .then((data) => !cancelled && setState({ data, error: null, loading: false }))
      .catch(
        (error: unknown) =>
          !cancelled && setState((s) => ({ ...s, error: error as Error, loading: false })),
      );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, ...deps]);
  useEffect(() => {
    let cancel = run();
    const unsubscribe = db.subscribe(() => {
      cancel();
      cancel = run();
    });
    return () => {
      cancel();
      unsubscribe();
    };
  }, [db, run]);
  return state;
}
