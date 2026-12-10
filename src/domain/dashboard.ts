import type { Db } from '../db/db';
import type { WorkEvent } from './types';
import { round2, today } from './util';

export interface HomeStats {
  works: number;
  pieces: number;
  inStudio: number;
  out: number;
  outValue: number;
  owed: number;
  overdue: number;
  soldThisYear: number;
  soldCountThisYear: number;
  needsReview: number;
  places: number;
}

export interface PlaceOut {
  locationId: string;
  name: string;
  kind: string;
  city: string | null;
  region: string | null;
  count: number;
  value: number;
  oldestOut: string;
  newestOut: string;
  owed: number;
  thumbs: { workId: string; thumb: string | null; title: string }[];
}

export async function homeStats(db: Db, on = today()): Promise<HomeStats> {
  const year = on.slice(0, 4);
  const row = await db.get<HomeStats>(
    `SELECT
      (SELECT count(*) FROM works WHERE archived = 0) AS works,
      (SELECT count(*) FROM items i JOIN works w ON w.id = i.work_id WHERE w.archived = 0) AS pieces,
      (SELECT count(*) FROM items i JOIN works w ON w.id = i.work_id WHERE w.archived = 0 AND i.status = 'available') AS in_studio,
      (SELECT count(*) FROM consignment_items ci JOIN consignments c ON c.id = ci.consignment_id
         WHERE ci.returned_at IS NULL AND ci.sale_id IS NULL AND c.status = 'open') AS out,
      COALESCE((SELECT sum(ci.retail_price) FROM consignment_items ci JOIN consignments c ON c.id = ci.consignment_id
         WHERE ci.returned_at IS NULL AND ci.sale_id IS NULL AND c.status = 'open'), 0) AS out_value,
      COALESCE((SELECT sum(net_amount - paid_amount) FROM sales WHERE paid_amount < net_amount - 0.005), 0) AS owed,
      COALESCE((SELECT sum(net_amount - paid_amount) FROM sales
         WHERE paid_amount < net_amount - 0.005 AND due_date IS NOT NULL AND due_date < ?), 0) AS overdue,
      COALESCE((SELECT sum(sale_price) FROM sales WHERE substr(sale_date, 1, 4) = ?), 0) AS sold_this_year,
      (SELECT count(*) FROM sales WHERE substr(sale_date, 1, 4) = ?) AS sold_count_this_year,
      (SELECT count(*) FROM works WHERE needs_review = 1 AND archived = 0) AS needs_review,
      (SELECT count(*) FROM locations WHERE archived = 0 AND kind NOT IN ('studio','storage')) AS places`,
    [on, year, year],
  );
  const stats = row!;
  return { ...stats, owed: round2(stats.owed), overdue: round2(stats.overdue) };
}

/** What is out at each gallery, shop or show right now. */
export async function outByPlace(db: Db): Promise<PlaceOut[]> {
  const rows = await db.all<{
    locationId: string;
    name: string;
    kind: string;
    city: string | null;
    region: string | null;
    workId: string;
    thumb: string | null;
    title: string;
    retailPrice: number | null;
    dateOut: string;
  }>(
    `SELECT l.id AS location_id, l.name, l.kind, l.city, l.region, w.id AS work_id, w.image_thumb AS thumb, w.title,
            ci.retail_price, c.date_out
     FROM consignment_items ci
     JOIN consignments c ON c.id = ci.consignment_id
     JOIN locations l ON l.id = c.location_id
     JOIN items i ON i.id = ci.item_id
     JOIN works w ON w.id = i.work_id
     WHERE ci.returned_at IS NULL AND ci.sale_id IS NULL AND c.status = 'open'
     ORDER BY c.date_out`,
  );
  const owedRows = await db.all<{ locationId: string; owed: number }>(
    `SELECT location_id, sum(net_amount - paid_amount) AS owed FROM sales
     WHERE location_id IS NOT NULL AND paid_amount < net_amount - 0.005 GROUP BY location_id`,
  );
  const owedBy = new Map(owedRows.map((r) => [r.locationId, r.owed]));
  const places = new Map<string, PlaceOut>();
  for (const r of rows) {
    let p = places.get(r.locationId);
    if (!p) {
      p = {
        locationId: r.locationId,
        name: r.name,
        kind: r.kind,
        city: r.city,
        region: r.region,
        count: 0,
        value: 0,
        oldestOut: r.dateOut,
        newestOut: r.dateOut,
        owed: round2(owedBy.get(r.locationId) ?? 0),
        thumbs: [],
      };
      places.set(r.locationId, p);
    }
    p.count++;
    p.value += r.retailPrice ?? 0;
    if (r.dateOut < p.oldestOut) p.oldestOut = r.dateOut;
    if (r.dateOut > p.newestOut) p.newestOut = r.dateOut;
    if (!p.thumbs.some((t) => t.workId === r.workId))
      p.thumbs.push({ workId: r.workId, thumb: r.thumb, title: r.title });
  }
  return [...places.values()].sort((a, b) => a.oldestOut.localeCompare(b.oldestOut));
}

export interface Activity extends WorkEvent {
  workTitle: string;
  thumb: string | null;
}

export async function recentActivity(db: Db, limit = 8): Promise<Activity[]> {
  return db.all<Activity>(
    `SELECT e.*, w.title AS work_title, w.image_thumb AS thumb, l.name AS location_name
     FROM events e JOIN works w ON w.id = e.work_id LEFT JOIN locations l ON l.id = e.location_id
     ORDER BY e.date DESC, e.created_at DESC LIMIT ?`,
    [limit],
  );
}

/** Monthly sales totals for the last `months` months, oldest first. */
export async function salesByMonth(
  db: Db,
  months = 12,
  on = today(),
): Promise<{ month: string; total: number }[]> {
  const end = new Date(Number(on.slice(0, 4)), Number(on.slice(5, 7)) - 1, 1);
  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(end.getFullYear(), end.getMonth() - i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const rows = await db.all<{ month: string; total: number }>(
    `SELECT substr(sale_date, 1, 7) AS month, sum(sale_price) AS total FROM sales
     WHERE substr(sale_date, 1, 7) >= ? GROUP BY month`,
    [keys[0]],
  );
  const map = new Map(rows.map((r) => [r.month, r.total]));
  return keys.map((month) => ({ month, total: map.get(month) ?? 0 }));
}
