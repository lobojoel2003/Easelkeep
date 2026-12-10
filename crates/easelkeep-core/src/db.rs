//! A small, typed-at-the-edges bridge between the UI's JSON world and SQLite.
//!
//! The schema and queries live in the TypeScript domain layer so that the
//! exact same code runs in the desktop app, in the browser demo and in the
//! unit tests. This module only has to do three things well: open the file
//! safely, run read-only queries, and apply groups of writes atomically.

use std::path::Path;
use std::time::Duration;

use rusqlite::types::{Value as SqlValue, ValueRef};
use rusqlite::{params_from_iter, Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Number, Value};

use crate::error::{Error, Result};

/// One SQL statement with positional (`?`) parameters.
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
pub struct Statement {
    pub sql: String,
    #[serde(default)]
    pub params: Vec<Value>,
}

impl Statement {
    pub fn new(sql: impl Into<String>, params: Vec<Value>) -> Self {
        Self {
            sql: sql.into(),
            params,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
pub struct BatchResult {
    /// Rows changed across all statements in the batch.
    pub changes: u64,
}

pub type Row = Map<String, Value>;

pub struct Database {
    conn: Connection,
}

impl Database {
    /// Opens (creating if needed) the database file with sensible defaults
    /// for a single-user desktop app.
    pub fn open(path: &Path) -> Result<Self> {
        let conn = Connection::open_with_flags(
            path,
            OpenFlags::SQLITE_OPEN_READ_WRITE
                | OpenFlags::SQLITE_OPEN_CREATE
                | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )?;
        Self::configure(conn, true)
    }

    pub fn open_in_memory() -> Result<Self> {
        Self::configure(Connection::open_in_memory()?, false)
    }

    fn configure(conn: Connection, wal: bool) -> Result<Self> {
        conn.busy_timeout(Duration::from_secs(5))?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        if wal {
            // WAL keeps the UI responsive while a snapshot is taken for sync.
            conn.pragma_update(None, "journal_mode", "WAL")?;
            conn.pragma_update(None, "synchronous", "NORMAL")?;
        }
        Ok(Self { conn })
    }

    /// Runs one read-only statement and returns its rows as JSON objects.
    pub fn query(&self, sql: &str, params: &[Value]) -> Result<Vec<Row>> {
        let mut stmt = self.conn.prepare(sql)?;
        if !stmt.readonly() {
            return Err(Error::NotReadOnly);
        }
        let names: Vec<String> = stmt.column_names().map(|s| s.to_string()).collect();
        let values = to_sql_values(params);
        let mut rows = stmt.query(params_from_iter(values.iter()))?;
        let mut out = Vec::new();
        while let Some(row) = rows.next()? {
            let mut obj = Map::with_capacity(names.len());
            for (i, name) in names.iter().enumerate() {
                obj.insert(name.clone(), from_sql_value(row.get_ref(i)?));
            }
            out.push(obj);
        }
        Ok(out)
    }

    /// Applies every statement inside one transaction: either all of them
    /// take effect or none do.
    pub fn batch(&mut self, statements: &[Statement]) -> Result<BatchResult> {
        let before = self.conn.total_changes();
        let tx = self.conn.transaction()?;
        for statement in statements {
            let values = to_sql_values(&statement.params);
            let mut stmt = tx.prepare(&statement.sql)?;
            if stmt.column_count() > 0 {
                // Statements such as `PRAGMA x = y` or `INSERT .. RETURNING`
                // produce rows; drain them so the statement completes.
                let mut rows = stmt.query(params_from_iter(values.iter()))?;
                while rows.next()?.is_some() {}
            } else {
                stmt.execute(params_from_iter(values.iter()))?;
            }
        }
        tx.commit()?;
        Ok(BatchResult {
            changes: self.conn.total_changes().saturating_sub(before),
        })
    }

    /// Writes a consistent, compacted copy of the database to `dest`
    /// (which must not exist yet). Safe to call while the app is in use.
    pub fn snapshot_to(&self, dest: &Path) -> Result<()> {
        if dest.exists() {
            std::fs::remove_file(dest)?;
        }
        let dest_str = dest.to_string_lossy().to_string();
        self.conn.execute("VACUUM INTO ?1", [dest_str])?;
        Ok(())
    }

    /// Flushes the write-ahead log into the main file so the `.sqlite`
    /// file on disk is complete on its own.
    pub fn checkpoint(&self) -> Result<()> {
        self.conn
            .query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))?;
        Ok(())
    }

    pub fn integrity_ok(&self) -> Result<bool> {
        let result: String = self
            .conn
            .query_row("PRAGMA quick_check", [], |row| row.get(0))?;
        Ok(result == "ok")
    }
}

fn to_sql_values(params: &[Value]) -> Vec<SqlValue> {
    params.iter().map(to_sql_value).collect()
}

fn to_sql_value(value: &Value) -> SqlValue {
    match value {
        Value::Null => SqlValue::Null,
        Value::Bool(b) => SqlValue::Integer(i64::from(*b)),
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                SqlValue::Integer(i)
            } else if let Some(f) = n.as_f64() {
                SqlValue::Real(f)
            } else {
                SqlValue::Text(n.to_string())
            }
        }
        Value::String(s) => SqlValue::Text(s.clone()),
        other => SqlValue::Text(other.to_string()),
    }
}

fn from_sql_value(value: ValueRef<'_>) -> Value {
    match value {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(i) => Value::Number(i.into()),
        ValueRef::Real(f) => Number::from_f64(f).map_or(Value::Null, Value::Number),
        ValueRef::Text(t) => Value::String(String::from_utf8_lossy(t).into_owned()),
        ValueRef::Blob(b) => Value::String(hex(b)),
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn db() -> Database {
        let mut db = Database::open_in_memory().unwrap();
        db.batch(&[Statement::new(
            "CREATE TABLE works (id TEXT PRIMARY KEY, title TEXT NOT NULL, price REAL, qty INTEGER, sold INTEGER)",
            vec![],
        )])
        .unwrap();
        db
    }

    #[test]
    fn round_trips_json_types() {
        let mut db = db();
        db.batch(&[Statement::new(
            "INSERT INTO works VALUES (?, ?, ?, ?, ?)",
            vec![
                json!("w1"),
                json!("Blue Heron"),
                json!(1250.5),
                json!(3),
                json!(true),
            ],
        )])
        .unwrap();
        let rows = db
            .query("SELECT * FROM works WHERE id = ?", &[json!("w1")])
            .unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0]["title"], json!("Blue Heron"));
        assert_eq!(rows[0]["price"], json!(1250.5));
        assert_eq!(rows[0]["qty"], json!(3));
        assert_eq!(rows[0]["sold"], json!(1));
    }

    #[test]
    fn query_refuses_writes() {
        let db = db();
        let err = db
            .query("DELETE FROM works", &[])
            .expect_err("writes must go through batch");
        assert!(matches!(err, Error::NotReadOnly));
    }

    #[test]
    fn table_valued_pragmas_are_readable() {
        let db = db();
        let rows = db
            .query("SELECT user_version FROM pragma_user_version", &[])
            .unwrap();
        assert_eq!(rows[0]["user_version"], json!(0));
    }

    #[test]
    fn batch_is_atomic() {
        let mut db = db();
        let result = db.batch(&[
            Statement::new("INSERT INTO works (id, title) VALUES ('a', 'One')", vec![]),
            Statement::new(
                "INSERT INTO works (id, title) VALUES ('a', 'Duplicate')",
                vec![],
            ),
        ]);
        assert!(result.is_err());
        let rows = db.query("SELECT count(*) AS n FROM works", &[]).unwrap();
        assert_eq!(rows[0]["n"], json!(0), "first insert must be rolled back");
    }

    #[test]
    fn batch_counts_changes_and_handles_pragmas() {
        let mut db = db();
        let result = db
            .batch(&[
                Statement::new("INSERT INTO works (id, title) VALUES ('a', 'One')", vec![]),
                Statement::new("INSERT INTO works (id, title) VALUES ('b', 'Two')", vec![]),
                Statement::new("UPDATE works SET qty = 1", vec![]),
                Statement::new("PRAGMA user_version = 3", vec![]),
            ])
            .unwrap();
        assert_eq!(result.changes, 4); // 2 inserts + 2 updated rows
        let rows = db
            .query("SELECT user_version FROM pragma_user_version", &[])
            .unwrap();
        assert_eq!(rows[0]["user_version"], json!(3));
    }

    #[test]
    fn snapshot_writes_a_readable_copy() {
        let dir = tempfile::tempdir().unwrap();
        let mut db = Database::open(&dir.path().join("live.sqlite")).unwrap();
        db.batch(&[
            Statement::new("CREATE TABLE t (x INTEGER)", vec![]),
            Statement::new("INSERT INTO t VALUES (42)", vec![]),
        ])
        .unwrap();
        let copy = dir.path().join("copy.sqlite");
        db.snapshot_to(&copy).unwrap();
        // A second snapshot replaces the first rather than failing.
        db.snapshot_to(&copy).unwrap();
        let other = Database::open(&copy).unwrap();
        assert!(other.integrity_ok().unwrap());
        let rows = other.query("SELECT x FROM t", &[]).unwrap();
        assert_eq!(rows[0]["x"], json!(42));
    }
}
