import type { Db } from '../db/db';
import type { Unit } from './types';

export interface Settings {
  artistName: string;
  studioName: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  city: string;
  /** Two-letter US state code; drives the consignment-law clause. */
  region: string;
  currency: string;
  unit: Unit;
  inventoryPrefix: string;
  defaultCommission: number;
  defaultPaymentDays: number;
  defaultTermDays: number;
  syncFolder: string;
  autoSync: boolean;
  onboarded: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  artistName: '',
  studioName: '',
  email: '',
  phone: '',
  website: '',
  address: '',
  city: '',
  region: '',
  currency: 'USD',
  unit: 'in',
  inventoryPrefix: 'EK',
  defaultCommission: 50,
  defaultPaymentDays: 30,
  defaultTermDays: 180,
  syncFolder: '',
  autoSync: true,
  onboarded: false,
};

type Key = keyof Settings;

function decode(key: Key, raw: string | null): Settings[Key] {
  const fallback = DEFAULT_SETTINGS[key];
  if (raw === null || raw === undefined) return fallback;
  if (typeof fallback === 'number') {
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  }
  if (typeof fallback === 'boolean') return raw === '1' || raw === 'true';
  return raw;
}

function encode(value: Settings[Key]): string {
  if (typeof value === 'boolean') return value ? '1' : '0';
  return String(value);
}

export async function loadSettings(db: Db): Promise<Settings> {
  const rows = await db.all<{ key: string; value: string | null }>(
    'SELECT key, value FROM settings',
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const out = { ...DEFAULT_SETTINGS } as Record<Key, Settings[Key]>;
  for (const key of Object.keys(DEFAULT_SETTINGS) as Key[]) {
    if (map.has(key)) out[key] = decode(key, map.get(key) ?? null);
  }
  return out as Settings;
}

export async function saveSettings(db: Db, patch: Partial<Settings>): Promise<void> {
  const statements = (Object.entries(patch) as [Key, Settings[Key]][])
    .filter(([key]) => key in DEFAULT_SETTINGS)
    .map(([key, value]) => ({
      sql: 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      params: [key, encode(value)],
    }));
  await db.write(statements);
}

export function artistLine(s: Settings): string {
  return s.studioName
    ? `${s.artistName || 'The Artist'} · ${s.studioName}`
    : s.artistName || 'The Artist';
}
