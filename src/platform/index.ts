import type { Platform } from './types';

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** The desktop bridge inside the app, the in-memory demo everywhere else. */
export async function createPlatform(): Promise<Platform> {
  if (!__DEMO__ && isTauri()) {
    const { createTauriPlatform } = await import('./tauri');
    return createTauriPlatform();
  }
  const { createWebPlatform } = await import('./web');
  return createWebPlatform();
}

export type { Platform } from './types';
