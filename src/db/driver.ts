/** A positional-parameter SQL statement, as understood by every driver. */
export interface Stmt {
  sql: string;
  params?: unknown[];
}

export type RawRow = Record<string, unknown>;

/**
 * The only thing a storage backend has to provide. The desktop app talks to
 * SQLite through Rust; the browser demo and the tests use sql.js.
 */
export interface Driver {
  query(sql: string, params: unknown[]): Promise<RawRow[]>;
  /** Runs every statement in one transaction. */
  batch(statements: Stmt[]): Promise<{ changes: number }>;
}
