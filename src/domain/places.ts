import type { Db } from '../db/db';
import type { Location, LocationKind } from './types';
import { nowIso, uid } from './util';

export interface LocationInput {
  name: string;
  kind: LocationKind;
  contactName?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  region?: string | null;
  commissionPct?: number | null;
  paymentDays?: number | null;
  notes?: string | null;
  isHome?: boolean;
}

export interface LocationSummary extends Location {
  /** Pieces physically there right now. */
  itemCount: number;
  /** Pieces there on an open consignment. */
  consignedCount: number;
  consignedValue: number;
  oldestOut: string | null;
  owed: number;
  soldCount: number;
  soldValue: number;
}

export async function listLocations(
  db: Db,
  opts: { archived?: boolean } = {},
): Promise<LocationSummary[]> {
  return db.all<LocationSummary>(
    `SELECT l.*,
       (SELECT count(*) FROM items i WHERE i.location_id = l.id AND i.status NOT IN ('sold','gifted','lost')) AS item_count,
       (SELECT count(*) FROM consignment_items ci JOIN consignments c ON c.id = ci.consignment_id
          WHERE c.location_id = l.id AND ci.returned_at IS NULL AND ci.sale_id IS NULL) AS consigned_count,
       COALESCE((SELECT sum(ci.retail_price) FROM consignment_items ci JOIN consignments c ON c.id = ci.consignment_id
          WHERE c.location_id = l.id AND ci.returned_at IS NULL AND ci.sale_id IS NULL), 0) AS consigned_value,
       (SELECT min(c.date_out) FROM consignment_items ci JOIN consignments c ON c.id = ci.consignment_id
          WHERE c.location_id = l.id AND ci.returned_at IS NULL AND ci.sale_id IS NULL) AS oldest_out,
       COALESCE((SELECT sum(s.net_amount - s.paid_amount) FROM sales s
          WHERE s.location_id = l.id AND s.paid_amount < s.net_amount - 0.005), 0) AS owed,
       (SELECT count(*) FROM sales s WHERE s.location_id = l.id) AS sold_count,
       COALESCE((SELECT sum(s.sale_price) FROM sales s WHERE s.location_id = l.id), 0) AS sold_value
     FROM locations l
     WHERE l.archived = ?
     ORDER BY l.is_home DESC, CASE l.kind WHEN 'studio' THEN 0 WHEN 'storage' THEN 1 ELSE 2 END, l.name COLLATE NOCASE`,
    [opts.archived ? 1 : 0],
  );
}

export async function getLocation(db: Db, id: string): Promise<Location | undefined> {
  return db.get<Location>('SELECT * FROM locations WHERE id = ?', [id]);
}

export async function saveLocation(db: Db, input: LocationInput, id?: string): Promise<string> {
  const at = nowIso();
  const values = [
    input.name.trim() || 'Untitled place',
    input.kind,
    input.contactName?.trim() || null,
    input.email?.trim() || null,
    input.phone?.trim() || null,
    input.address?.trim() || null,
    input.city?.trim() || null,
    input.region?.trim().toUpperCase() || null,
    input.commissionPct ?? null,
    input.paymentDays ?? null,
    input.notes?.trim() || null,
  ];
  if (id) {
    await db.write([
      {
        sql: `UPDATE locations SET name = ?, kind = ?, contact_name = ?, email = ?, phone = ?, address = ?, city = ?,
                region = ?, commission_pct = ?, payment_days = ?, notes = ?, updated_at = ? WHERE id = ?`,
        params: [...values, at, id],
      },
    ]);
    return id;
  }
  const newId = uid();
  await db.write([
    {
      sql: `INSERT INTO locations (id, name, kind, contact_name, email, phone, address, city, region, commission_pct,
              payment_days, notes, is_home, archived, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      params: [newId, ...values, input.isHome ? 1 : 0, at, at],
    },
  ]);
  return newId;
}

/** Makes sure there is a home studio to put new work in. */
export async function ensureHome(db: Db, name = 'Studio'): Promise<string> {
  const existing = await db.value<string>(
    'SELECT id FROM locations WHERE is_home = 1 ORDER BY created_at LIMIT 1',
  );
  if (existing) return existing;
  return saveLocation(db, { name, kind: 'studio', isHome: true });
}

export async function setLocationArchived(db: Db, id: string, archived: boolean): Promise<void> {
  if (archived) {
    const busy = await db.value<number>(
      `SELECT count(*) FROM items WHERE location_id = ? AND status IN ('available','consigned','reserved')`,
      [id],
    );
    if (busy)
      throw new Error(
        'Move or return the pieces that are still there before archiving this place.',
      );
  }
  await db.write([
    {
      sql: 'UPDATE locations SET archived = ?, updated_at = ? WHERE id = ?',
      params: [archived ? 1 : 0, nowIso(), id],
    },
  ]);
}

export function isVenue(kind: LocationKind): boolean {
  return kind === 'gallery' || kind === 'shop' || kind === 'show' || kind === 'other';
}

export function placeAddress(l: Pick<Location, 'address' | 'city' | 'region'>): string {
  return [l.address, [l.city, l.region].filter(Boolean).join(', ')].filter(Boolean).join(', ');
}
