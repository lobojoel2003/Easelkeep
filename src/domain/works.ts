import type { Db } from '../db/db';
import type { Stmt } from '../db/driver';
import { eventStmt } from './events';
import { editionLabel, money } from './format';
import { cleanPrefix, nextNumber } from './numbering';
import type {
  Category,
  DocRecord,
  Item,
  ItemStatus,
  ItemView,
  PricePoint,
  Unit,
  Work,
  WorkEvent,
  WorkSummary,
} from './types';
import { nowIso, today, uid } from './util';

export interface WorkInput {
  title: string;
  category: Category;
  medium?: string | null;
  height?: number | null;
  width?: number | null;
  depth?: number | null;
  unit?: Unit;
  year?: number | null;
  editionSize?: number | null;
  apCount?: number;
  price?: number | null;
  framed?: boolean;
  description?: string | null;
  notes?: string | null;
  needsReview?: boolean;
  sourceFile?: string | null;
  inventoryNo?: string;
  locationId?: string | null;
  createdAt?: string;
}

export interface ImageFields {
  original: string;
  display: string;
  thumb: string;
  width: number;
  height: number;
  takenAt: string | null;
  camera: string | null;
  palette: string[];
}

const SUMMARY_SQL = `
  SELECT w.*,
    (SELECT count(*) FROM items i WHERE i.work_id = w.id) AS item_count,
    (SELECT count(*) FROM items i WHERE i.work_id = w.id AND i.status = 'available') AS available_count,
    (SELECT count(*) FROM items i WHERE i.work_id = w.id AND i.status = 'consigned') AS consigned_count,
    (SELECT count(*) FROM items i WHERE i.work_id = w.id AND i.status = 'sold') AS sold_count,
    (SELECT i.status FROM items i WHERE i.work_id = w.id ORDER BY i.is_ap, i.edition_no LIMIT 1) AS first_status,
    (SELECT i.location_id FROM items i WHERE i.work_id = w.id ORDER BY i.is_ap, i.edition_no LIMIT 1) AS location_id,
    (SELECT l.name FROM items i JOIN locations l ON l.id = i.location_id
       WHERE i.work_id = w.id ORDER BY i.is_ap, i.edition_no LIMIT 1) AS location_name
  FROM works w`;

type SummaryRow = Omit<WorkSummary, 'status'> & { firstStatus: ItemStatus | null };

function summarise(row: SummaryRow): WorkSummary {
  let status: ItemStatus;
  if (row.itemCount <= 1) status = row.firstStatus ?? 'available';
  else if (row.availableCount > 0) status = 'available';
  else if (row.consignedCount > 0) status = 'consigned';
  else if (row.soldCount > 0) status = 'sold';
  else status = row.firstStatus ?? 'available';
  return { ...row, status };
}

export async function listWorks(db: Db, opts: { archived?: boolean } = {}): Promise<WorkSummary[]> {
  const rows = await db.all<SummaryRow>(
    `${SUMMARY_SQL} WHERE w.archived = ? ORDER BY w.created_at DESC, w.inventory_no DESC`,
    [opts.archived ? 1 : 0],
  );
  return rows.map(summarise);
}

export async function getWorkSummary(db: Db, id: string): Promise<WorkSummary | undefined> {
  const row = await db.get<SummaryRow>(`${SUMMARY_SQL} WHERE w.id = ?`, [id]);
  return row && summarise(row);
}

export async function getWork(db: Db, id: string): Promise<Work | undefined> {
  return db.get<Work>('SELECT * FROM works WHERE id = ?', [id]);
}

export async function getItems(db: Db, workId: string): Promise<ItemView[]> {
  const rows = await db.all<
    Omit<ItemView, 'label'> & { editionSize: number | null; apCount: number }
  >(
    `SELECT i.*, l.name AS location_name, w.edition_size, w.ap_count,
       (SELECT c.id FROM consignment_items ci JOIN consignments c ON c.id = ci.consignment_id
          WHERE ci.item_id = i.id AND ci.returned_at IS NULL AND ci.sale_id IS NULL ORDER BY c.date_out DESC LIMIT 1) AS consignment_id,
       (SELECT c.number FROM consignment_items ci JOIN consignments c ON c.id = ci.consignment_id
          WHERE ci.item_id = i.id AND ci.returned_at IS NULL AND ci.sale_id IS NULL ORDER BY c.date_out DESC LIMIT 1) AS consignment_number,
       (SELECT s.id FROM sales s WHERE s.item_id = i.id ORDER BY s.sale_date DESC LIMIT 1) AS sale_id
     FROM items i
     JOIN works w ON w.id = i.work_id
     LEFT JOIN locations l ON l.id = i.location_id
     WHERE i.work_id = ?
     ORDER BY i.is_ap, i.edition_no`,
    [workId],
  );
  return rows.map(({ editionSize, apCount, ...r }) => ({
    ...r,
    label: editionLabel(r.editionNo, r.isAp, editionSize, apCount) || 'Original',
  }));
}

export async function getItem(db: Db, itemId: string): Promise<Item | undefined> {
  return db.get<Item>('SELECT * FROM items WHERE id = ?', [itemId]);
}

export async function homeLocationId(db: Db): Promise<string | null> {
  return (
    (await db.value<string>(
      'SELECT id FROM locations WHERE is_home = 1 AND archived = 0 ORDER BY created_at LIMIT 1',
    )) ?? null
  );
}

function itemRows(
  workId: string,
  editionSize: number | null,
  apCount: number,
  locationId: string | null,
  at: string,
  from = { edition: 1, ap: 1 },
): Stmt[] {
  const out: Stmt[] = [];
  const insert = (editionNo: number | null, isAp: boolean) =>
    out.push({
      sql: `INSERT INTO items (id, work_id, edition_no, is_ap, status, location_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'available', ?, ?, ?)`,
      params: [uid(), workId, editionNo, isAp ? 1 : 0, locationId, at, at],
    });
  if (!editionSize) {
    if (from.edition === 1) insert(null, false);
  } else {
    for (let n = from.edition; n <= editionSize; n++) insert(n, false);
  }
  for (let n = from.ap; n <= apCount; n++) insert(n, true);
  return out;
}

function priceStmt(workId: string, price: number, date: string, note: string | null): Stmt {
  return {
    sql: 'INSERT INTO price_history (id, work_id, price, effective_at, note) VALUES (?, ?, ?, ?, ?)',
    params: [uid(), workId, price, date, note],
  };
}

export async function createWork(
  db: Db,
  input: WorkInput,
  opts: { prefix: string; image?: ImageFields; currency?: string },
): Promise<string> {
  const id = uid();
  const at = input.createdAt ?? nowIso();
  const date = at.slice(0, 10);
  const prefix = cleanPrefix(opts.prefix, 'EK');
  const inventoryNo =
    input.inventoryNo ?? (await nextNumber(db, 'work', prefix, Number(date.slice(0, 4))));
  const locationId = input.locationId === undefined ? await homeLocationId(db) : input.locationId;
  const editionSize =
    input.editionSize && input.editionSize > 0 ? Math.floor(input.editionSize) : null;
  const apCount = Math.max(0, Math.floor(input.apCount ?? 0));
  const img = opts.image;

  const statements: Stmt[] = [
    {
      sql: `INSERT INTO works (id, inventory_no, title, category, medium, height, width, depth, unit, year,
              edition_size, ap_count, price, framed, description, notes,
              image_original, image_display, image_thumb, image_width, image_height, palette, photo_taken_at, camera,
              source_file, needs_review, archived, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      params: [
        id,
        inventoryNo,
        input.title.trim() || 'Untitled',
        input.category,
        input.medium ?? null,
        input.height ?? null,
        input.width ?? null,
        input.depth ?? null,
        input.unit ?? 'in',
        input.year ?? null,
        editionSize,
        apCount,
        input.price ?? null,
        input.framed ? 1 : 0,
        input.description ?? null,
        input.notes ?? null,
        img?.original ?? null,
        img?.display ?? null,
        img?.thumb ?? null,
        img?.width ?? null,
        img?.height ?? null,
        img ? JSON.stringify(img.palette) : null,
        img?.takenAt ?? null,
        img?.camera ?? null,
        input.sourceFile ?? null,
        input.needsReview ? 1 : 0,
        at,
        at,
      ],
    },
    ...itemRows(id, editionSize, apCount, locationId, at),
    eventStmt({
      workId: id,
      kind: 'created',
      date,
      locationId,
      title: input.needsReview ? 'Added from a photo' : 'Added to inventory',
      detail: inventoryNo,
    }),
  ];
  if (input.price) {
    statements.push(priceStmt(id, input.price, date, 'Initial price'));
  }
  await db.write(statements);
  return id;
}

export type WorkPatch = Partial<
  Pick<
    Work,
    | 'title'
    | 'category'
    | 'medium'
    | 'height'
    | 'width'
    | 'depth'
    | 'unit'
    | 'year'
    | 'price'
    | 'framed'
    | 'description'
    | 'notes'
    | 'inventoryNo'
    | 'needsReview'
    | 'editionSize'
    | 'apCount'
  >
> & { priceNote?: string };

const PATCHABLE: Record<string, string> = {
  title: 'title',
  category: 'category',
  medium: 'medium',
  height: 'height',
  width: 'width',
  depth: 'depth',
  unit: 'unit',
  year: 'year',
  price: 'price',
  framed: 'framed',
  description: 'description',
  notes: 'notes',
  inventoryNo: 'inventory_no',
  needsReview: 'needs_review',
  editionSize: 'edition_size',
  apCount: 'ap_count',
};

export async function updateWork(
  db: Db,
  id: string,
  patch: WorkPatch,
  opts: { currency?: string } = {},
): Promise<void> {
  const work = await getWork(db, id);
  if (!work) throw new Error('That work no longer exists.');
  const at = nowIso();
  const sets: string[] = [];
  const params: unknown[] = [];
  for (const [key, column] of Object.entries(PATCHABLE)) {
    if (key in patch) {
      sets.push(`${column} = ?`);
      params.push((patch as Record<string, unknown>)[key] ?? null);
    }
  }
  const statements: Stmt[] = [];
  if (sets.length) {
    statements.push({
      sql: `UPDATE works SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`,
      params: [...params, at, id],
    });
  }

  if (
    'price' in patch &&
    patch.price !== work.price &&
    patch.price !== null &&
    patch.price !== undefined
  ) {
    statements.push(priceStmt(id, patch.price, today(), patch.priceNote ?? null));
    statements.push(
      eventStmt({
        workId: id,
        kind: 'priced',
        date: today(),
        title: work.price ? 'Price changed' : 'Priced',
        detail: work.price
          ? `${money(work.price, opts.currency)} → ${money(patch.price, opts.currency)}`
          : money(patch.price, opts.currency),
      }),
    );
  }

  const newSize = 'editionSize' in patch ? patch.editionSize || null : work.editionSize;
  const newAp = 'apCount' in patch ? Math.max(0, patch.apCount ?? 0) : work.apCount;
  if (newSize !== work.editionSize || newAp !== work.apCount) {
    statements.push(...(await editionChanges(db, work, newSize, newAp, at)));
  }
  await db.write(statements);
}

/** Adds or removes items when an edition size changes. */
async function editionChanges(
  db: Db,
  work: Work,
  newSize: number | null,
  newAp: number,
  at: string,
): Promise<Stmt[]> {
  const items = await db.all<Item & { used: number }>(
    `SELECT i.*,
       (SELECT count(*) FROM consignment_items ci WHERE ci.item_id = i.id) +
       (SELECT count(*) FROM sales s WHERE s.item_id = i.id) AS used
     FROM items i WHERE i.work_id = ?`,
    [work.id],
  );
  const home = items.find((i) => i.locationId)?.locationId ?? (await homeLocationId(db));
  const statements: Stmt[] = [];
  const removable = (i: Item & { used: number }) => i.status === 'available' && i.used === 0;
  const drop = (i: Item & { used: number }) => {
    if (!removable(i)) {
      throw new Error(
        `${editionLabel(i.editionNo, i.isAp, work.editionSize, work.apCount) || 'This piece'} has been consigned or sold, so the edition can’t shrink below it.`,
      );
    }
    statements.push({ sql: 'DELETE FROM items WHERE id = ?', params: [i.id] });
  };

  const numbered = items.filter((i) => !i.isAp);
  const aps = items.filter((i) => i.isAp);

  if (!newSize) {
    // Becoming a unique work: keep a single un-numbered item.
    const keep =
      numbered.find((i) => i.editionNo === null) ??
      numbered.find((i) => !removable(i)) ??
      numbered[0];
    for (const i of numbered) if (i !== keep) drop(i);
    if (keep && keep.editionNo !== null) {
      statements.push({
        sql: 'UPDATE items SET edition_no = NULL, updated_at = ? WHERE id = ?',
        params: [at, keep.id],
      });
    }
    if (!keep) statements.push(...itemRows(work.id, null, 0, home, at));
  } else {
    const plain = numbered.find((i) => i.editionNo === null);
    if (plain) {
      // A unique work becoming an edition: the existing piece becomes no. 1.
      statements.push({
        sql: 'UPDATE items SET edition_no = 1, updated_at = ? WHERE id = ?',
        params: [at, plain.id],
      });
    }
    const highest = Math.max(plain ? 1 : 0, ...numbered.map((i) => i.editionNo ?? 0));
    for (const i of numbered) if ((i.editionNo ?? 0) > newSize) drop(i);
    if (highest < newSize)
      statements.push(...itemRows(work.id, newSize, 0, home, at, { edition: highest + 1, ap: 1 }));
  }

  const highestAp = Math.max(0, ...aps.map((i) => i.editionNo ?? 0));
  for (const i of aps) if ((i.editionNo ?? 0) > newAp) drop(i);
  if (highestAp < newAp) {
    for (let n = highestAp + 1; n <= newAp; n++) {
      statements.push({
        sql: `INSERT INTO items (id, work_id, edition_no, is_ap, status, location_id, created_at, updated_at)
              VALUES (?, ?, ?, 1, 'available', ?, ?, ?)`,
        params: [uid(), work.id, n, home, at, at],
      });
    }
  }
  return statements;
}

export async function setWorkImage(db: Db, id: string, img: ImageFields): Promise<void> {
  await db.write([
    {
      sql: `UPDATE works SET image_original = ?, image_display = ?, image_thumb = ?, image_width = ?, image_height = ?,
              palette = ?, photo_taken_at = ?, camera = ?, updated_at = ? WHERE id = ?`,
      params: [
        img.original,
        img.display,
        img.thumb,
        img.width,
        img.height,
        JSON.stringify(img.palette),
        img.takenAt,
        img.camera,
        nowIso(),
        id,
      ],
    },
  ]);
}

export async function setArchived(db: Db, id: string, archived: boolean): Promise<void> {
  await db.write([
    {
      sql: 'UPDATE works SET archived = ?, updated_at = ? WHERE id = ?',
      params: [archived ? 1 : 0, nowIso(), id],
    },
  ]);
}

/** Whether a work has history (consignments or sales) that must be kept. */
export async function hasHistory(db: Db, id: string): Promise<boolean> {
  const n = await db.value<number>(
    `SELECT (SELECT count(*) FROM consignment_items ci JOIN items i ON i.id = ci.item_id WHERE i.work_id = ?) +
            (SELECT count(*) FROM sales s JOIN items i ON i.id = s.item_id WHERE i.work_id = ?)`,
    [id, id],
  );
  return (n ?? 0) > 0;
}

/** Deletes a work that was never consigned or sold. Returns its image folder. */
export async function deleteWork(db: Db, id: string): Promise<string | null> {
  if (await hasHistory(db, id)) {
    throw new Error(
      'This work has consignment or sale history. Archive it instead so the record is kept.',
    );
  }
  const work = await getWork(db, id);
  await db.write([{ sql: 'DELETE FROM works WHERE id = ?', params: [id] }]);
  return work?.imageThumb ? work.imageThumb.split('/').slice(0, -1).join('/') : null;
}

export async function setItemStatus(
  db: Db,
  itemId: string,
  status: Extract<ItemStatus, 'available' | 'reserved' | 'gifted' | 'lost'>,
  locationId: string | null,
  note?: string,
): Promise<void> {
  const item = await getItem(db, itemId);
  if (!item) throw new Error('That piece no longer exists.');
  if (item.status === 'consigned' || item.status === 'sold') {
    throw new Error('Return it from its consignment (or undo the sale) first.');
  }
  const loc = locationId
    ? await db.value<string>('SELECT name FROM locations WHERE id = ?', [locationId])
    : null;
  const labels: Record<string, string> = {
    available: loc ? `Moved to ${loc}` : 'Marked available',
    reserved: 'Reserved',
    gifted: 'Gifted',
    lost: 'Marked lost or damaged',
  };
  await db.write([
    {
      sql: 'UPDATE items SET status = ?, location_id = ?, notes = COALESCE(?, notes), updated_at = ? WHERE id = ?',
      params: [status, locationId, note ?? null, nowIso(), itemId],
    },
    eventStmt({
      workId: item.workId,
      itemId,
      kind: status === 'available' ? 'moved' : 'note',
      date: today(),
      locationId,
      title: labels[status] ?? 'Updated',
      detail: note ?? null,
    }),
  ]);
}

export async function priceHistory(db: Db, workId: string): Promise<PricePoint[]> {
  return db.all<PricePoint>(
    'SELECT * FROM price_history WHERE work_id = ? ORDER BY effective_at, rowid',
    [workId],
  );
}

export async function workEvents(db: Db, workId: string): Promise<WorkEvent[]> {
  return db.all<WorkEvent>(
    `SELECT e.*, l.name AS location_name FROM events e LEFT JOIN locations l ON l.id = e.location_id
     WHERE e.work_id = ? ORDER BY e.date, e.created_at`,
    [workId],
  );
}

export async function addNote(
  db: Db,
  workId: string,
  title: string,
  detail: string | null,
  date = today(),
) {
  await db.write([
    eventStmt({
      workId,
      kind: title.toLowerCase().startsWith('exhibit') ? 'exhibited' : 'note',
      date,
      title,
      detail,
    }),
  ]);
}

export async function workDocuments(db: Db, workId: string): Promise<DocRecord[]> {
  return db.all<DocRecord>(
    `SELECT DISTINCT d.* FROM documents d
     LEFT JOIN consignment_items ci ON ci.consignment_id = d.consignment_id
     LEFT JOIN items i ON i.id = ci.item_id
     WHERE d.work_id = ? OR i.work_id = ?
     ORDER BY d.created_at DESC`,
    [workId, workId],
  );
}

export function parsePalette(work: Pick<Work, 'palette'>): string[] {
  if (!work.palette) return [];
  try {
    const p = JSON.parse(work.palette) as unknown;
    return Array.isArray(p) ? p.filter((c): c is string => typeof c === 'string') : [];
  } catch {
    return [];
  }
}
