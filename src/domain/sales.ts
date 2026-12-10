import type { Db } from '../db/db';
import type { Stmt } from '../db/driver';
import { closeIfDoneStmt, openLineForItem } from './consign';
import { eventStmt } from './events';
import { editionLabel, money } from './format';
import { nextNumber } from './numbering';
import type { Sale, SaleView } from './types';
import { addDays, daysBetween, nowIso, round2, today, uid } from './util';
import { getItem, homeLocationId } from './works';

export interface SaleInput {
  itemId: string;
  saleDate?: string;
  salePrice: number;
  /** Defaults to the consignment's commission, or 0 for a studio sale. */
  commissionPct?: number;
  buyerName?: string | null;
  buyerEmail?: string | null;
  buyerAddress?: string | null;
  notes?: string | null;
  /** For a direct sale: whether the money is already in hand. */
  paidInFull?: boolean;
  currency?: string;
}

export function netAmount(price: number, commissionPct: number): number {
  return round2(price * (1 - commissionPct / 100));
}

export function owed(sale: Pick<Sale, 'netAmount' | 'paidAmount'>): number {
  return Math.max(0, round2(sale.netAmount - sale.paidAmount));
}

export function isPaid(sale: Pick<Sale, 'netAmount' | 'paidAmount'>): boolean {
  return owed(sale) < 0.01;
}

/** Days past the payment due date (0 when not yet due or paid). */
export function daysOverdue(
  sale: Pick<Sale, 'dueDate' | 'netAmount' | 'paidAmount'>,
  on = today(),
): number {
  if (isPaid(sale) || !sale.dueDate) return 0;
  return sale.dueDate < on ? daysBetween(sale.dueDate, on) : 0;
}

export async function recordSale(db: Db, input: SaleInput): Promise<string> {
  const item = await getItem(db, input.itemId);
  if (!item) throw new Error('That piece no longer exists.');
  if (item.status === 'sold') throw new Error('That piece is already marked as sold.');
  if (!(input.salePrice >= 0)) throw new Error('Enter the sale price.');

  const work = (await db.get<{
    title: string;
    editionSize: number | null;
    apCount: number;
    inventoryNo: string;
  }>('SELECT title, edition_size, ap_count, inventory_no FROM works WHERE id = ?', [item.workId]))!;
  const line = await openLineForItem(db, item.id);
  const saleDate = input.saleDate ?? today();
  const commissionPct = input.commissionPct ?? line?.commissionPct ?? 0;
  const net = netAmount(input.salePrice, commissionPct);
  const viaVenue = Boolean(line);
  const paidNow = !viaVenue && (input.paidInFull ?? true);
  const dueDate = line
    ? addDays(saleDate, line.paymentDays)
    : paidNow
      ? null
      : addDays(saleDate, 30);
  const id = uid();
  const at = nowIso();
  const number = await nextNumber(db, 'sale', 'S', Number(saleDate.slice(0, 4)));
  const locationId = line?.locationId ?? item.locationId ?? null;
  const locationName = locationId
    ? await db.value<string>('SELECT name FROM locations WHERE id = ?', [locationId])
    : null;
  const label = editionLabel(item.editionNo, item.isAp, work.editionSize, work.apCount);

  const statements: Stmt[] = [
    {
      sql: `INSERT INTO sales (id, number, item_id, location_id, consignment_id, sale_date, sale_price, commission_pct,
              net_amount, due_date, paid_amount, paid_at, buyer_name, buyer_email, buyer_address, notes, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        id,
        number,
        item.id,
        viaVenue ? locationId : null,
        line?.consignmentId ?? null,
        saleDate,
        input.salePrice,
        commissionPct,
        net,
        dueDate,
        paidNow ? net : 0,
        paidNow ? saleDate : null,
        input.buyerName?.trim() || null,
        input.buyerEmail?.trim() || null,
        input.buyerAddress?.trim() || null,
        input.notes?.trim() || null,
        at,
        at,
      ],
    },
    {
      sql: `UPDATE items SET status = 'sold', location_id = NULL, updated_at = ? WHERE id = ?`,
      params: [at, item.id],
    },
    eventStmt({
      workId: item.workId,
      itemId: item.id,
      kind: 'sold',
      date: saleDate,
      locationId: viaVenue ? locationId : null,
      refId: id,
      title: viaVenue && locationName ? `Sold through ${locationName}` : 'Sold from the studio',
      detail: [
        label,
        money(input.salePrice, input.currency),
        input.buyerName?.trim() ? `to ${input.buyerName.trim()}` : null,
      ]
        .filter(Boolean)
        .join(' · '),
    }),
  ];
  if (line) {
    statements.push(
      { sql: 'UPDATE consignment_items SET sale_id = ? WHERE id = ?', params: [id, line.id] },
      closeIfDoneStmt(line.consignmentId, at),
    );
  }
  if (paidNow) {
    statements.push(
      eventStmt({
        workId: item.workId,
        itemId: item.id,
        kind: 'paid',
        date: saleDate,
        refId: id,
        title: 'Payment received',
        detail: money(net, input.currency),
      }),
    );
  }
  await db.write(statements);
  return id;
}

export async function recordPayment(
  db: Db,
  saleId: string,
  amount: number,
  date: string = today(),
  currency?: string,
): Promise<void> {
  const sale = await getSale(db, saleId);
  if (!sale) throw new Error('That sale no longer exists.');
  if (!(amount > 0)) throw new Error('Enter the amount received.');
  const paid = round2(sale.paidAmount + amount);
  const done = paid >= sale.netAmount - 0.005;
  await db.write([
    {
      sql: 'UPDATE sales SET paid_amount = ?, paid_at = ?, updated_at = ? WHERE id = ?',
      params: [paid, done ? date : null, nowIso(), saleId],
    },
    eventStmt({
      workId: sale.workId,
      itemId: sale.itemId,
      kind: 'paid',
      date,
      locationId: sale.locationId,
      refId: saleId,
      title: done ? 'Paid in full' : 'Partial payment received',
      detail: `${money(amount, currency)}${sale.locationName ? ` from ${sale.locationName}` : ''}`,
    }),
  ]);
}

export async function markReminded(
  db: Db,
  saleIds: string[],
  date: string = today(),
): Promise<void> {
  await db.write(
    saleIds.map((id) => ({
      sql: 'UPDATE sales SET last_reminder_at = ?, reminder_count = reminder_count + 1, updated_at = ? WHERE id = ?',
      params: [date, nowIso(), id],
    })),
  );
}

export async function updateBuyer(
  db: Db,
  saleId: string,
  buyer: {
    buyerName?: string | null;
    buyerEmail?: string | null;
    buyerAddress?: string | null;
    notes?: string | null;
  },
): Promise<void> {
  await db.write([
    {
      sql: 'UPDATE sales SET buyer_name = ?, buyer_email = ?, buyer_address = ?, notes = ?, updated_at = ? WHERE id = ?',
      params: [
        buyer.buyerName?.trim() || null,
        buyer.buyerEmail?.trim() || null,
        buyer.buyerAddress?.trim() || null,
        buyer.notes?.trim() || null,
        nowIso(),
        saleId,
      ],
    },
  ]);
}

/** Undoes a sale recorded by mistake: the piece goes back where it was. */
export async function deleteSale(db: Db, saleId: string): Promise<void> {
  const sale = await getSale(db, saleId);
  if (!sale) return;
  const at = nowIso();
  const statements: Stmt[] = [];
  if (sale.consignmentId) {
    statements.push(
      { sql: 'UPDATE consignment_items SET sale_id = NULL WHERE sale_id = ?', params: [saleId] },
      {
        sql: `UPDATE consignments SET status = 'open', updated_at = ? WHERE id = ?`,
        params: [at, sale.consignmentId],
      },
      {
        sql: `UPDATE items SET status = 'consigned', location_id = ?, updated_at = ? WHERE id = ?`,
        params: [sale.locationId, at, sale.itemId],
      },
    );
  } else {
    statements.push({
      sql: `UPDATE items SET status = 'available', location_id = ?, updated_at = ? WHERE id = ?`,
      params: [await homeLocationId(db), at, sale.itemId],
    });
  }
  statements.push(
    { sql: `DELETE FROM events WHERE ref_id = ? AND kind IN ('sold','paid')`, params: [saleId] },
    { sql: 'DELETE FROM sales WHERE id = ?', params: [saleId] },
  );
  await db.write(statements);
}

const VIEW_SQL = `
  SELECT s.*, i.work_id, i.edition_no, i.is_ap, w.title, w.inventory_no, w.edition_size, w.ap_count, w.image_thumb,
         l.name AS location_name, l.email AS location_email, l.contact_name AS location_contact,
         l.region AS location_region, c.number AS consignment_number, c.region AS consignment_region
  FROM sales s
  JOIN items i ON i.id = s.item_id
  JOIN works w ON w.id = i.work_id
  LEFT JOIN locations l ON l.id = s.location_id
  LEFT JOIN consignments c ON c.id = s.consignment_id`;

export async function getSale(db: Db, id: string): Promise<SaleView | undefined> {
  return db.get<SaleView>(`${VIEW_SQL} WHERE s.id = ?`, [id]);
}

export async function listSales(
  db: Db,
  filter: { unpaidOnly?: boolean; locationId?: string; workId?: string; year?: number } = {},
): Promise<SaleView[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filter.unpaidOnly) where.push('s.paid_amount < s.net_amount - 0.005');
  if (filter.locationId) {
    where.push('s.location_id = ?');
    params.push(filter.locationId);
  }
  if (filter.workId) {
    where.push('i.work_id = ?');
    params.push(filter.workId);
  }
  if (filter.year) {
    where.push('substr(s.sale_date, 1, 4) = ?');
    params.push(String(filter.year));
  }
  return db.all<SaleView>(
    `${VIEW_SQL} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY s.sale_date DESC, s.number DESC`,
    params,
  );
}

export interface UnpaidGroup {
  locationId: string | null;
  locationName: string;
  email: string | null;
  contact: string | null;
  sales: SaleView[];
  total: number;
  oldestDays: number;
  maxOverdue: number;
}

/** Unpaid sales grouped by who owes the money (a gallery, or buyers directly). */
export async function unpaidByPayer(db: Db, on = today()): Promise<UnpaidGroup[]> {
  const sales = await listSales(db, { unpaidOnly: true });
  const groups = new Map<string, UnpaidGroup>();
  for (const s of sales) {
    const key = s.locationId ?? `buyer:${s.id}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        locationId: s.locationId,
        locationName: s.locationName ?? s.buyerName ?? 'Direct buyer',
        email: s.locationId ? s.locationEmail : s.buyerEmail,
        contact: s.locationId ? s.locationContact : s.buyerName,
        sales: [],
        total: 0,
        oldestDays: 0,
        maxOverdue: 0,
      };
      groups.set(key, g);
    }
    g.sales.push(s);
    g.total = round2(g.total + owed(s));
    g.oldestDays = Math.max(g.oldestDays, daysBetween(s.saleDate, on));
    g.maxOverdue = Math.max(g.maxOverdue, daysOverdue(s, on));
  }
  return [...groups.values()].sort((a, b) => b.maxOverdue - a.maxOverdue || b.total - a.total);
}
