import type { Driver, RawRow, Stmt } from './driver';
import { MIGRATIONS, SCHEMA_VERSION, splitSql } from './schema';

const camel = (key: string) => key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

export function toCamel<T>(row: RawRow): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) out[camel(k)] = v;
  return out as T;
}

const BUMP_REVISION: Stmt = {
  sql: "UPDATE settings SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT) WHERE key = 'revision'",
};

export type Listener = (revision: number) => void;

/**
 * The app's handle on its data. Reads return camelCased objects; every write
 * is atomic and bumps a revision counter that the UI and sync watch.
 */
export class Db {
  private listeners = new Set<Listener>();
  private localRevision = 0;

  constructor(readonly driver: Driver) {}

  async all<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    const rows = await this.driver.query(sql, params);
    return rows.map((r) => toCamel<T>(r));
  }

  async get<T>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    return (await this.all<T>(sql, params))[0];
  }

  async value<T = unknown>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    const rows = await this.driver.query(sql, params);
    const first = rows[0];
    return first ? (Object.values(first)[0] as T) : undefined;
  }

  /** Applies all statements atomically and notifies listeners. */
  async write(statements: Stmt[]): Promise<void> {
    if (statements.length === 0) return;
    await this.driver.batch([...statements, BUMP_REVISION]);
    this.localRevision++;
    for (const l of this.listeners) l(this.localRevision);
  }

  /** The persisted revision, used by folder sync to detect changes. */
  async revision(): Promise<number> {
    return Number(
      (await this.value<string>("SELECT value FROM settings WHERE key = 'revision'")) ?? 0,
    );
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Tell listeners the data changed underneath us (e.g. after a sync pull). */
  notifyExternalChange(): void {
    this.localRevision++;
    for (const l of this.listeners) l(this.localRevision);
  }

  async schemaVersion(): Promise<number> {
    return Number((await this.value<number>('SELECT user_version FROM pragma_user_version')) ?? 0);
  }

  /** Brings the schema up to date. Returns the number of migrations run. */
  async migrate(): Promise<number> {
    const current = await this.schemaVersion();
    if (current > SCHEMA_VERSION) {
      throw new Error(
        'This library was saved by a newer version of Easelkeep. Please update the app to open it.',
      );
    }
    for (let v = current; v < SCHEMA_VERSION; v++) {
      await this.driver.batch([
        ...splitSql(MIGRATIONS[v]),
        { sql: `PRAGMA user_version = ${v + 1}` },
      ]);
    }
    return SCHEMA_VERSION - current;
  }
}
