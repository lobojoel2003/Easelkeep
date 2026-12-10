import type { Db } from '../db/db';

type Numbered = { table: 'works' | 'consignments' | 'sales'; column: 'inventory_no' | 'number' };

const TARGETS: Record<'work' | 'consignment' | 'sale', Numbered> = {
  work: { table: 'works', column: 'inventory_no' },
  consignment: { table: 'consignments', column: 'number' },
  sale: { table: 'sales', column: 'number' },
};

export function cleanPrefix(prefix: string, fallback: string): string {
  const p = prefix
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  return p || fallback;
}

/**
 * Next human-readable number such as `EK-2026-014`, `C-2026-003` or
 * `S-2026-021`. Sequences restart each year, which is how most artists
 * already number their work.
 */
export async function nextNumber(
  db: Db,
  kind: keyof typeof TARGETS,
  prefix: string,
  year: number = new Date().getFullYear(),
  reserved: string[] = [],
): Promise<string> {
  const { table, column } = TARGETS[kind];
  const stem = `${prefix}-${year}-`;
  const rows = await db.all<{ n: string }>(
    `SELECT ${column} AS n FROM ${table} WHERE ${column} LIKE ?`,
    [`${stem}%`],
  );
  let max = 0;
  for (const n of [...rows.map((r) => r.n), ...reserved]) {
    if (!n.startsWith(stem)) continue;
    const seq = Number(n.slice(stem.length));
    if (Number.isFinite(seq)) max = Math.max(max, seq);
  }
  return `${stem}${String(max + 1).padStart(3, '0')}`;
}
