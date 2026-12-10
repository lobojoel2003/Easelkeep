import type { Db } from '../db/db';
import type { DocRecord, DocumentKind } from './types';
import { nowIso, uid } from './util';

export async function recordDocument(
  db: Db,
  doc: {
    kind: DocumentKind;
    title: string;
    path: string;
    workId?: string | null;
    itemId?: string | null;
    consignmentId?: string | null;
    saleId?: string | null;
  },
): Promise<string> {
  const id = uid();
  await db.write([
    // Regenerating a document replaces the earlier record for the same file.
    { sql: 'DELETE FROM documents WHERE path = ?', params: [doc.path] },
    {
      sql: `INSERT INTO documents (id, kind, title, path, work_id, item_id, consignment_id, sale_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        id,
        doc.kind,
        doc.title,
        doc.path,
        doc.workId ?? null,
        doc.itemId ?? null,
        doc.consignmentId ?? null,
        doc.saleId ?? null,
        nowIso(),
      ],
    },
  ]);
  return id;
}

export async function listDocuments(
  db: Db,
  filter: { consignmentId?: string; saleId?: string; kind?: DocumentKind } = {},
): Promise<DocRecord[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filter.consignmentId) {
    where.push('consignment_id = ?');
    params.push(filter.consignmentId);
  }
  if (filter.saleId) {
    where.push('sale_id = ?');
    params.push(filter.saleId);
  }
  if (filter.kind) {
    where.push('kind = ?');
    params.push(filter.kind);
  }
  return db.all<DocRecord>(
    `SELECT * FROM documents ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC`,
    params,
  );
}
