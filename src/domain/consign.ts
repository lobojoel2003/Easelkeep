import type { Db } from '../db/db';
import type { Stmt } from '../db/driver';
import { eventStmt } from './events';
import { editionLabel } from './format';
import { nextNumber } from './numbering';
import { getLocation, isVenue } from './places';
import type { Consignment, ConsignmentLine, Location } from './types';
import { addDays, nowIso, round2, today, uid } from './util';
import { homeLocationId } from './works';

export interface ConsignInput {
  locationId: string;
  itemIds: string[];
  dateOut?: string;
  termEnd?: string | null;
  commissionPct: number;
  paymentDays: number;
  region?: string | null;
  notes?: string | null;
  /** Retail price per item; defaults to each work's current price. */
  prices?: Record<string, number | null>;
}

export interface ConsignmentView extends Consignment {
  location: Location;
  lines: ConsignmentLine[];
  totals: { retail: number; artistNet: number; out: number; sold: number; returned: number };
}

export interface ConsignmentSummary extends Consignment {
  locationName: string;
  lineCount: number;
  outCount: number;
  soldCount: number;
  retailValue: number;
}

/**
 * Picks one available piece for each selected work: the piece itself for a
 * unique work, or the lowest-numbered impression still in the studio for an
 * edition (artist’s proofs only if nothing else is left).
 */
export async function pickItems(
  db: Db,
  workIds: string[],
): Promise<{ itemIds: string[]; unavailable: string[] }> {
  const itemIds: string[] = [];
  const unavailable: string[] = [];
  for (const workId of workIds) {
    const id = await db.value<string>(
      `SELECT id FROM items WHERE work_id = ? AND status = 'available'
       ORDER BY is_ap, edition_no LIMIT 1`,
      [workId],
    );
    if (id) itemIds.push(id);
    else unavailable.push(workId);
  }
  return { itemIds, unavailable };
}

export async function consign(db: Db, input: ConsignInput): Promise<string> {
  if (input.itemIds.length === 0) throw new Error('Choose at least one piece to consign.');
  const location = await getLocation(db, input.locationId);
  if (!location) throw new Error('Choose where the work is going.');
  if (!isVenue(location.kind)) {
    throw new Error(
      `${location.name} is a ${location.kind}, not a gallery or shop. Use “Move” for your own spaces.`,
    );
  }
  const placeholders = input.itemIds.map(() => '?').join(',');
  const items = await db.all<{
    id: string;
    workId: string;
    status: string;
    price: number | null;
    title: string;
    editionNo: number | null;
    isAp: number;
    editionSize: number | null;
    apCount: number;
  }>(
    `SELECT i.id, i.work_id, i.status, w.price, w.title, i.edition_no, i.is_ap, w.edition_size, w.ap_count
     FROM items i JOIN works w ON w.id = i.work_id WHERE i.id IN (${placeholders})`,
    input.itemIds,
  );
  if (items.length !== new Set(input.itemIds).size)
    throw new Error('Some of those pieces no longer exist.');
  const busy = items.filter((i) => i.status !== 'available');
  if (busy.length) {
    throw new Error(
      `${busy.map((b) => b.title).join(', ')} ${busy.length === 1 ? 'is' : 'are'} not in the studio right now.`,
    );
  }

  const id = uid();
  const at = nowIso();
  const dateOut = input.dateOut ?? today();
  const number = await nextNumber(db, 'consignment', 'C', Number(dateOut.slice(0, 4)));
  const statements: Stmt[] = [
    {
      sql: `INSERT INTO consignments (id, number, location_id, date_out, term_end, commission_pct, payment_days,
              region, status, notes, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`,
      params: [
        id,
        number,
        location.id,
        dateOut,
        input.termEnd ?? null,
        input.commissionPct,
        input.paymentDays,
        (input.region ?? location.region)?.toUpperCase() || null,
        input.notes ?? null,
        at,
        at,
      ],
    },
  ];
  for (const item of items) {
    const price = input.prices && item.id in input.prices ? input.prices[item.id] : item.price;
    statements.push(
      {
        sql: `INSERT INTO consignment_items (id, consignment_id, item_id, retail_price) VALUES (?, ?, ?, ?)`,
        params: [uid(), id, item.id, price ?? null],
      },
      {
        sql: `UPDATE items SET status = 'consigned', location_id = ?, updated_at = ? WHERE id = ?`,
        params: [location.id, at, item.id],
      },
      eventStmt({
        workId: item.workId,
        itemId: item.id,
        kind: 'consigned',
        date: dateOut,
        locationId: location.id,
        refId: id,
        title: `Consigned to ${location.name}`,
        detail: [number, editionLabel(item.editionNo, item.isAp, item.editionSize, item.apCount)]
          .filter(Boolean)
          .join(' · '),
      }),
    );
  }
  await db.write(statements);
  return id;
}

const LINE_SQL = `
  SELECT ci.*, i.work_id, i.edition_no, i.is_ap, i.status AS item_status,
         w.title, w.inventory_no, w.medium, w.height, w.width, w.depth, w.unit, w.year,
         w.edition_size, w.ap_count, w.image_thumb, w.framed
  FROM consignment_items ci
  JOIN items i ON i.id = ci.item_id
  JOIN works w ON w.id = i.work_id`;

export async function getConsignment(db: Db, id: string): Promise<ConsignmentView | undefined> {
  const c = await db.get<Consignment>('SELECT * FROM consignments WHERE id = ?', [id]);
  if (!c) return undefined;
  const location = (await getLocation(db, c.locationId))!;
  const lines = await db.all<ConsignmentLine>(
    `${LINE_SQL} WHERE ci.consignment_id = ? ORDER BY w.inventory_no, i.edition_no`,
    [id],
  );
  const retail = lines.reduce((s, l) => s + (l.retailPrice ?? 0), 0);
  return {
    ...c,
    location,
    lines,
    totals: {
      retail,
      artistNet: round2(retail * (1 - c.commissionPct / 100)),
      out: lines.filter((l) => !l.returnedAt && !l.saleId).length,
      sold: lines.filter((l) => l.saleId).length,
      returned: lines.filter((l) => l.returnedAt).length,
    },
  };
}

export async function listConsignments(db: Db, locationId?: string): Promise<ConsignmentSummary[]> {
  return db.all<ConsignmentSummary>(
    `SELECT c.*, l.name AS location_name,
       (SELECT count(*) FROM consignment_items ci WHERE ci.consignment_id = c.id) AS line_count,
       (SELECT count(*) FROM consignment_items ci WHERE ci.consignment_id = c.id AND ci.returned_at IS NULL AND ci.sale_id IS NULL) AS out_count,
       (SELECT count(*) FROM consignment_items ci WHERE ci.consignment_id = c.id AND ci.sale_id IS NOT NULL) AS sold_count,
       COALESCE((SELECT sum(ci.retail_price) FROM consignment_items ci WHERE ci.consignment_id = c.id), 0) AS retail_value
     FROM consignments c JOIN locations l ON l.id = c.location_id
     ${locationId ? 'WHERE c.location_id = ?' : ''}
     ORDER BY c.status = 'closed', c.date_out DESC, c.number DESC`,
    locationId ? [locationId] : [],
  );
}

/** The open consignment line for a piece, if it is out right now. */
export async function openLineForItem(
  db: Db,
  itemId: string,
): Promise<
  | (ConsignmentLine & {
      commissionPct: number;
      paymentDays: number;
      locationId: string;
      number: string;
    })
  | undefined
> {
  return db.get(
    `${LINE_SQL.replace('SELECT ci.*,', 'SELECT ci.*, c.commission_pct, c.payment_days, c.location_id, c.number,')}
     JOIN consignments c ON c.id = ci.consignment_id
     WHERE ci.item_id = ? AND ci.returned_at IS NULL AND ci.sale_id IS NULL AND c.status = 'open'
     ORDER BY c.date_out DESC LIMIT 1`,
    [itemId],
  );
}

/** Statement that closes the consignment once nothing is left out. */
export function closeIfDoneStmt(consignmentId: string, at: string): Stmt {
  return {
    sql: `UPDATE consignments SET status = 'closed', updated_at = ?
          WHERE id = ? AND status = 'open' AND NOT EXISTS (
            SELECT 1 FROM consignment_items ci WHERE ci.consignment_id = consignments.id
              AND ci.returned_at IS NULL AND ci.sale_id IS NULL)`,
    params: [at, consignmentId],
  };
}

export async function returnItems(
  db: Db,
  consignmentId: string,
  itemIds: string[],
  date: string = today(),
  toLocationId?: string | null,
): Promise<void> {
  const view = await getConsignment(db, consignmentId);
  if (!view) throw new Error('That consignment no longer exists.');
  const home = toLocationId ?? (await homeLocationId(db));
  const at = nowIso();
  const statements: Stmt[] = [];
  for (const line of view.lines) {
    if (!itemIds.includes(line.itemId) || line.returnedAt || line.saleId) continue;
    statements.push(
      { sql: 'UPDATE consignment_items SET returned_at = ? WHERE id = ?', params: [date, line.id] },
      {
        sql: `UPDATE items SET status = 'available', location_id = ?, updated_at = ? WHERE id = ?`,
        params: [home, at, line.itemId],
      },
      eventStmt({
        workId: line.workId,
        itemId: line.itemId,
        kind: 'returned',
        date,
        locationId: view.locationId,
        refId: consignmentId,
        title: `Returned from ${view.location.name}`,
        detail: view.number,
      }),
    );
  }
  if (statements.length === 0) return;
  statements.push(closeIfDoneStmt(consignmentId, at));
  await db.write(statements);
}

export async function markSigned(
  db: Db,
  consignmentId: string,
  date: string | null = today(),
): Promise<void> {
  await db.write([
    {
      sql: 'UPDATE consignments SET signed_at = ?, updated_at = ? WHERE id = ?',
      params: [date, nowIso(), consignmentId],
    },
  ]);
}

export async function updateConsignmentTerms(
  db: Db,
  id: string,
  patch: { termEnd?: string | null; notes?: string | null },
): Promise<void> {
  await db.write([
    {
      sql: 'UPDATE consignments SET term_end = ?, notes = ?, updated_at = ? WHERE id = ?',
      params: [patch.termEnd ?? null, patch.notes ?? null, nowIso(), id],
    },
  ]);
}

export function defaultTermEnd(dateOut: string, termDays: number): string | null {
  return termDays > 0 ? addDays(dateOut, termDays) : null;
}
