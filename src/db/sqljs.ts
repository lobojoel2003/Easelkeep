import type { Database, SqlJsStatic, SqlValue } from 'sql.js';
import type { Driver, RawRow, Stmt } from './driver';

function bind(params: unknown[] = []): SqlValue[] {
  return params.map((p) => {
    if (p === undefined || p === null) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    if (typeof p === 'number' || typeof p === 'string') return p;
    if (p instanceof Uint8Array) return p;
    return JSON.stringify(p);
  });
}

/** An in-memory SQLite database (sql.js) behind the Driver interface. */
export class SqlJsDriver implements Driver {
  constructor(readonly db: Database) {
    db.run('PRAGMA foreign_keys = ON');
  }

  static async create(SQL: SqlJsStatic, bytes?: Uint8Array): Promise<SqlJsDriver> {
    return new SqlJsDriver(new SQL.Database(bytes));
  }

  async query(sql: string, params: unknown[]): Promise<RawRow[]> {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(bind(params));
      const rows: RawRow[] = [];
      while (stmt.step()) rows.push(stmt.getAsObject() as RawRow);
      return rows;
    } finally {
      stmt.free();
    }
  }

  async batch(statements: Stmt[]): Promise<{ changes: number }> {
    let changes = 0;
    this.db.run('BEGIN');
    try {
      for (const s of statements) {
        this.db.run(s.sql, bind(s.params));
        changes += this.db.getRowsModified();
      }
      this.db.run('COMMIT');
    } catch (e) {
      this.db.run('ROLLBACK');
      throw e;
    }
    return { changes };
  }
}
