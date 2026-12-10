import { parseDate } from './util';
import type { Unit } from './types';

const moneyFormats = new Map<string, Intl.NumberFormat>();

export function money(
  amount: number | null | undefined,
  currency = 'USD',
  cents?: boolean,
): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—';
  const showCents = cents ?? Math.round(amount * 100) % 100 !== 0;
  const key = `${currency}:${showCents}`;
  let f = moneyFormats.get(key);
  if (!f) {
    try {
      f = new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency,
        minimumFractionDigits: showCents ? 2 : 0,
        maximumFractionDigits: showCents ? 2 : 0,
      });
    } catch {
      f = new Intl.NumberFormat('en-US', {
        minimumFractionDigits: showCents ? 2 : 0,
        maximumFractionDigits: showCents ? 2 : 0,
      });
    }
    moneyFormats.set(key, f);
  }
  return f.format(amount);
}

function num(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

/** Gallery convention: height × width × depth. */
export function dimensions(
  w: { height: number | null; width: number | null; depth: number | null; unit: Unit },
  sep = ' × ',
): string {
  const parts = [w.height, w.width, w.depth].filter((n): n is number => n !== null && n > 0);
  if (parts.length === 0) return '';
  return `${parts.map(num).join(sep)} ${w.unit}`;
}

export function editionLabel(
  editionNo: number | null,
  isAp: number | boolean,
  editionSize: number | null,
  apCount = 0,
): string {
  if (editionNo === null) return '';
  if (isAp) return `AP ${editionNo}/${apCount || editionNo}`;
  return `${editionNo}/${editionSize ?? '?'}`;
}

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const longDateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});

export function fmtDate(iso: string | null | undefined, long = false): string {
  if (!iso) return '—';
  const d = parseDate(iso.length > 10 && iso.includes('T') ? iso : iso.slice(0, 10));
  if (Number.isNaN(d.getTime())) return iso;
  return (long ? longDateFormat : dateFormat).format(d);
}

export function daysLabel(days: number): string {
  if (days === 0) return 'today';
  if (days === 1) return '1 day';
  return `${days} days`;
}

export function percent(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  return `${num(n)}%`;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
