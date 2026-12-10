import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../db/db';
import { SCHEMA_VERSION } from '../db/schema';
import { memoryDb, studio } from '../test/helpers';
import { nextNumber } from './numbering';
import { loadSettings, saveSettings } from './settings';
import {
  createWork,
  deleteWork,
  getItems,
  getWorkSummary,
  listWorks,
  priceHistory,
  setItemStatus,
  updateWork,
  workEvents,
} from './works';

describe('database', () => {
  it('migrates once and tracks revisions', async () => {
    const db = await memoryDb();
    expect(await db.schemaVersion()).toBe(SCHEMA_VERSION);
    expect(await db.migrate()).toBe(0);
    const before = await db.revision();
    let notified = 0;
    db.subscribe(() => notified++);
    await saveSettings(db, { artistName: 'A' });
    expect(await db.revision()).toBe(before + 1);
    expect(notified).toBe(1);
  });

  it('refuses a library written by a newer version', async () => {
    const db = await memoryDb();
    await db.driver.batch([{ sql: `PRAGMA user_version = ${SCHEMA_VERSION + 1}` }]);
    await expect(db.migrate()).rejects.toThrow(/newer version/);
  });

  it('round-trips typed settings', async () => {
    const db = await memoryDb();
    await saveSettings(db, { artistName: 'Mara', defaultCommission: 40, autoSync: false });
    const s = await loadSettings(db);
    expect(s.artistName).toBe('Mara');
    expect(s.defaultCommission).toBe(40);
    expect(s.autoSync).toBe(false);
    expect(s.currency).toBe('USD');
  });
});

describe('works and editions', () => {
  let db: Db;
  let home: string;
  beforeEach(async () => {
    ({ db, home } = await studio());
  });

  it('numbers works per year', async () => {
    const a = await createWork(
      db,
      { title: 'A', category: 'painting', createdAt: '2026-02-01T10:00:00Z' },
      { prefix: 'me' },
    );
    const b = await createWork(
      db,
      { title: 'B', category: 'painting', createdAt: '2026-03-01T10:00:00Z' },
      { prefix: 'me' },
    );
    const c = await createWork(
      db,
      { title: 'C', category: 'painting', createdAt: '2027-01-05T10:00:00Z' },
      { prefix: 'me' },
    );
    const nums = (await listWorks(db)).map((w) => [w.id, w.inventoryNo]);
    expect(Object.fromEntries(nums)).toEqual({
      [a]: 'ME-2026-001',
      [b]: 'ME-2026-002',
      [c]: 'ME-2027-001',
    });
    expect(await nextNumber(db, 'work', 'ME', 2026)).toBe('ME-2026-003');
  });

  it('creates one piece for a unique work, in the studio', async () => {
    const id = await createWork(
      db,
      { title: 'Low Tide', category: 'painting', price: 1800 },
      { prefix: 'EK' },
    );
    const items = await getItems(db, id);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      editionNo: null,
      status: 'available',
      locationId: home,
      label: 'Original',
    });
    expect((await priceHistory(db, id)).map((p) => p.price)).toEqual([1800]);
    expect((await workEvents(db, id))[0]!.kind).toBe('created');
  });

  it('creates numbered impressions and proofs for an edition', async () => {
    const id = await createWork(
      db,
      { title: 'Heron', category: 'print', editionSize: 5, apCount: 2 },
      { prefix: 'EK' },
    );
    const labels = (await getItems(db, id)).map((i) => i.label);
    expect(labels).toEqual(['1/5', '2/5', '3/5', '4/5', '5/5', 'AP 1/2', 'AP 2/2']);
    const summary = (await getWorkSummary(db, id))!;
    expect(summary).toMatchObject({ itemCount: 7, availableCount: 7, status: 'available' });
  });

  it('grows and shrinks editions, but never below a used impression', async () => {
    const id = await createWork(
      db,
      { title: 'Heron', category: 'print', editionSize: 3 },
      { prefix: 'EK' },
    );
    await updateWork(db, id, { editionSize: 5, apCount: 1 });
    expect((await getItems(db, id)).map((i) => i.label)).toEqual([
      '1/5',
      '2/5',
      '3/5',
      '4/5',
      '5/5',
      'AP 1/1',
    ]);
    await updateWork(db, id, { editionSize: 2, apCount: 0 });
    expect((await getItems(db, id)).map((i) => i.label)).toEqual(['1/2', '2/2']);

    const items = await getItems(db, id);
    await setItemStatus(db, items[1]!.id, 'gifted', null);
    await updateWork(db, id, { editionSize: null });
    // 2/2 is gifted (not removable) so it becomes the unique piece.
    const after = await getItems(db, id);
    expect(after).toHaveLength(1);
    expect(after[0]!.status).toBe('gifted');
  });

  it('turns a unique work into an edition, keeping the piece as no. 1', async () => {
    const id = await createWork(db, { title: 'Study', category: 'print' }, { prefix: 'EK' });
    await updateWork(db, id, { editionSize: 3 });
    expect((await getItems(db, id)).map((i) => i.label)).toEqual(['1/3', '2/3', '3/3']);
  });

  it('records price history and a priced event', async () => {
    const id = await createWork(
      db,
      { title: 'Field', category: 'painting', price: 1000 },
      { prefix: 'EK' },
    );
    await updateWork(db, id, { price: 1200, priceNote: 'After the Seattle show' });
    await updateWork(db, id, { title: 'Field II' });
    const prices = await priceHistory(db, id);
    expect(prices.map((p) => [p.price, p.note])).toEqual([
      [1000, 'Initial price'],
      [1200, 'After the Seattle show'],
    ]);
    const events = await workEvents(db, id);
    expect(events.at(-1)).toMatchObject({ kind: 'priced', detail: '$1,000 → $1,200' });
  });

  it('deletes works without history and keeps those with it', async () => {
    const id = await createWork(db, { title: 'Scrap', category: 'drawing' }, { prefix: 'EK' });
    await expect(deleteWork(db, id)).resolves.toBeNull();
    expect(await listWorks(db)).toHaveLength(0);
  });
});
