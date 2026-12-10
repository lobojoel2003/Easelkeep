import initSqlJs from 'sql.js';
import { Db } from '../db/db';
import { SqlJsDriver } from '../db/sqljs';
import { ensureHome, saveLocation } from '../domain/places';
import { DEFAULT_SETTINGS, type Settings } from '../domain/settings';

export async function memoryDb(): Promise<Db> {
  const SQL = await initSqlJs();
  const db = new Db(await SqlJsDriver.create(SQL));
  await db.migrate();
  return db;
}

export const settings: Settings = {
  ...DEFAULT_SETTINGS,
  artistName: 'Mara Ellison',
  studioName: 'Ellison Studio',
  email: 'mara@example.com',
  city: 'Portland',
  region: 'OR',
};

/** A database with a studio and one gallery, ready for consignments. */
export async function studio() {
  const db = await memoryDb();
  const home = await ensureHome(db);
  const gallery = await saveLocation(db, {
    name: 'Harbor Light Gallery',
    kind: 'gallery',
    contactName: 'Dana Ruiz',
    email: 'dana@harborlight.example',
    city: 'Seattle',
    region: 'WA',
    commissionPct: 50,
    paymentDays: 30,
  });
  return { db, home, gallery };
}
