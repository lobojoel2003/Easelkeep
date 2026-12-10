import type { Db } from '../db/db';
import { dimensions, editionLabel } from './format';
import type { Unit } from './types';

function cell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** One row per physical piece: the spreadsheet most artists want. */
export async function inventoryCsv(db: Db): Promise<string> {
  const rows = await db.all<{
    inventoryNo: string;
    title: string;
    category: string;
    medium: string | null;
    height: number | null;
    width: number | null;
    depth: number | null;
    unit: Unit;
    year: number | null;
    editionNo: number | null;
    isAp: number;
    editionSize: number | null;
    apCount: number;
    price: number | null;
    status: string;
    location: string | null;
    salePrice: number | null;
    saleDate: string | null;
    buyer: string | null;
    paid: number | null;
    net: number | null;
  }>(
    `SELECT w.inventory_no, w.title, w.category, w.medium, w.height, w.width, w.depth, w.unit, w.year,
            i.edition_no, i.is_ap, w.edition_size, w.ap_count, w.price, i.status, l.name AS location,
            s.sale_price, s.sale_date, s.buyer_name AS buyer, s.paid_amount AS paid, s.net_amount AS net
     FROM items i
     JOIN works w ON w.id = i.work_id
     LEFT JOIN locations l ON l.id = i.location_id
     LEFT JOIN sales s ON s.item_id = i.id
     ORDER BY w.inventory_no, i.is_ap, i.edition_no`,
  );
  return toCsv(
    [
      'Inventory no.',
      'Title',
      'Category',
      'Medium',
      'Size',
      'Year',
      'Edition',
      'Price',
      'Status',
      'Location',
      'Sale date',
      'Sale price',
      'Buyer',
      'Artist net',
      'Paid',
    ],
    rows.map((r) => [
      r.inventoryNo,
      r.title,
      r.category,
      r.medium,
      dimensions(r),
      r.year,
      editionLabel(r.editionNo, r.isAp, r.editionSize, r.apCount),
      r.price,
      r.status,
      r.location,
      r.saleDate,
      r.salePrice,
      r.buyer,
      r.net,
      r.paid,
    ]),
  );
}

export async function salesCsv(db: Db): Promise<string> {
  const rows = await db.all<Record<string, unknown>>(
    `SELECT s.number, s.sale_date, w.inventory_no, w.title, i.edition_no, i.is_ap, w.edition_size, w.ap_count,
            l.name AS venue, s.sale_price, s.commission_pct, s.net_amount, s.paid_amount, s.due_date, s.paid_at,
            s.buyer_name, s.buyer_email
     FROM sales s JOIN items i ON i.id = s.item_id JOIN works w ON w.id = i.work_id
     LEFT JOIN locations l ON l.id = s.location_id ORDER BY s.sale_date`,
  );
  return toCsv(
    [
      'Sale no.',
      'Date',
      'Inventory no.',
      'Title',
      'Edition',
      'Venue',
      'Sale price',
      'Commission %',
      'Artist net',
      'Paid',
      'Due date',
      'Paid on',
      'Buyer',
      'Buyer email',
    ],
    rows.map((r) => [
      r.number,
      r.saleDate,
      r.inventoryNo,
      r.title,
      editionLabel(
        r.editionNo as number | null,
        r.isAp as number,
        r.editionSize as number | null,
        r.apCount as number,
      ),
      r.venue ?? 'Studio',
      r.salePrice,
      r.commissionPct,
      r.netAmount,
      r.paidAmount,
      r.dueDate,
      r.paidAt,
      r.buyerName,
      r.buyerEmail,
    ]),
  );
}

/** A complete, human-readable JSON copy of every table. */
export async function fullJson(db: Db, meta: Record<string, unknown>): Promise<string> {
  const tables = [
    'settings',
    'locations',
    'works',
    'items',
    'price_history',
    'consignments',
    'consignment_items',
    'sales',
    'events',
    'documents',
  ];
  const out: Record<string, unknown> = {
    format: 'easelkeep-export',
    version: 1,
    exportedAt: new Date().toISOString(),
    ...meta,
  };
  for (const t of tables) out[t] = await db.driver.query(`SELECT * FROM ${t}`, []);
  return JSON.stringify(out, null, 2);
}
