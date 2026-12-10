import type { Stmt } from '../db/driver';
import type { EventKind } from './types';
import { nowIso, uid } from './util';

export function eventStmt(e: {
  workId: string;
  itemId?: string | null;
  kind: EventKind;
  date: string;
  locationId?: string | null;
  refId?: string | null;
  title: string;
  detail?: string | null;
}): Stmt {
  return {
    sql: `INSERT INTO events (id, work_id, item_id, kind, date, location_id, ref_id, title, detail, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      uid(),
      e.workId,
      e.itemId ?? null,
      e.kind,
      e.date,
      e.locationId ?? null,
      e.refId ?? null,
      e.title,
      e.detail ?? null,
      nowIso(),
    ],
  };
}
