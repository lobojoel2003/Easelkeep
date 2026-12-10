import type { Stmt } from './driver';

/**
 * Database migrations. Each entry moves the schema from version N to N+1
 * and runs in one transaction together with the `user_version` bump.
 * Never edit a migration that has shipped; add a new one.
 */
export const MIGRATIONS: readonly string[] = [
  /* 1 — initial schema */ `
  CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT
  );

  CREATE TABLE locations (
    id             TEXT PRIMARY KEY,
    name           TEXT NOT NULL,
    kind           TEXT NOT NULL DEFAULT 'gallery',
    contact_name   TEXT,
    email          TEXT,
    phone          TEXT,
    address        TEXT,
    city           TEXT,
    region         TEXT,
    country        TEXT NOT NULL DEFAULT 'US',
    commission_pct REAL,
    payment_days   INTEGER,
    notes          TEXT,
    is_home        INTEGER NOT NULL DEFAULT 0,
    archived       INTEGER NOT NULL DEFAULT 0,
    created_at     TEXT NOT NULL,
    updated_at     TEXT NOT NULL
  );

  CREATE TABLE works (
    id             TEXT PRIMARY KEY,
    inventory_no   TEXT NOT NULL UNIQUE,
    title          TEXT NOT NULL,
    category       TEXT NOT NULL DEFAULT 'painting',
    medium         TEXT,
    height         REAL,
    width          REAL,
    depth          REAL,
    unit           TEXT NOT NULL DEFAULT 'in',
    year           INTEGER,
    edition_size   INTEGER,
    ap_count       INTEGER NOT NULL DEFAULT 0,
    price          REAL,
    framed         INTEGER NOT NULL DEFAULT 0,
    description    TEXT,
    notes          TEXT,
    image_original TEXT,
    image_display  TEXT,
    image_thumb    TEXT,
    image_width    INTEGER,
    image_height   INTEGER,
    palette        TEXT,
    photo_taken_at TEXT,
    camera         TEXT,
    source_file    TEXT,
    needs_review   INTEGER NOT NULL DEFAULT 0,
    archived       INTEGER NOT NULL DEFAULT 0,
    created_at     TEXT NOT NULL,
    updated_at     TEXT NOT NULL
  );

  -- One row per physical object: a unique painting has one item, an
  -- edition of 25 with 2 artist's proofs has 27.
  CREATE TABLE items (
    id          TEXT PRIMARY KEY,
    work_id     TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    edition_no  INTEGER,
    is_ap       INTEGER NOT NULL DEFAULT 0,
    status      TEXT NOT NULL DEFAULT 'available',
    location_id TEXT REFERENCES locations(id),
    notes       TEXT,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL,
    UNIQUE (work_id, is_ap, edition_no)
  );
  CREATE INDEX items_work ON items(work_id);
  CREATE INDEX items_location ON items(location_id);

  CREATE TABLE price_history (
    id           TEXT PRIMARY KEY,
    work_id      TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    price        REAL NOT NULL,
    effective_at TEXT NOT NULL,
    note         TEXT
  );
  CREATE INDEX price_history_work ON price_history(work_id, effective_at);

  CREATE TABLE consignments (
    id             TEXT PRIMARY KEY,
    number         TEXT NOT NULL UNIQUE,
    location_id    TEXT NOT NULL REFERENCES locations(id),
    date_out       TEXT NOT NULL,
    term_end       TEXT,
    commission_pct REAL NOT NULL,
    payment_days   INTEGER NOT NULL,
    region         TEXT,
    status         TEXT NOT NULL DEFAULT 'open',
    signed_at      TEXT,
    notes          TEXT,
    created_at     TEXT NOT NULL,
    updated_at     TEXT NOT NULL
  );
  CREATE INDEX consignments_location ON consignments(location_id);

  CREATE TABLE consignment_items (
    id             TEXT PRIMARY KEY,
    consignment_id TEXT NOT NULL REFERENCES consignments(id) ON DELETE CASCADE,
    item_id        TEXT NOT NULL REFERENCES items(id),
    retail_price   REAL,
    returned_at    TEXT,
    sale_id        TEXT,
    UNIQUE (consignment_id, item_id)
  );
  CREATE INDEX consignment_items_item ON consignment_items(item_id);

  CREATE TABLE sales (
    id              TEXT PRIMARY KEY,
    number          TEXT NOT NULL UNIQUE,
    item_id         TEXT NOT NULL REFERENCES items(id),
    location_id     TEXT REFERENCES locations(id),
    consignment_id  TEXT REFERENCES consignments(id),
    sale_date       TEXT NOT NULL,
    sale_price      REAL NOT NULL,
    commission_pct  REAL NOT NULL DEFAULT 0,
    net_amount      REAL NOT NULL,
    due_date        TEXT,
    paid_amount     REAL NOT NULL DEFAULT 0,
    paid_at         TEXT,
    buyer_name      TEXT,
    buyer_email     TEXT,
    buyer_address   TEXT,
    last_reminder_at TEXT,
    reminder_count  INTEGER NOT NULL DEFAULT 0,
    notes           TEXT,
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
  );
  CREATE INDEX sales_item ON sales(item_id);
  CREATE INDEX sales_location ON sales(location_id);

  -- Provenance and activity: everything that happened to a work.
  CREATE TABLE events (
    id          TEXT PRIMARY KEY,
    work_id     TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    item_id     TEXT REFERENCES items(id) ON DELETE CASCADE,
    kind        TEXT NOT NULL,
    date        TEXT NOT NULL,
    location_id TEXT REFERENCES locations(id),
    ref_id      TEXT,
    title       TEXT NOT NULL,
    detail      TEXT,
    created_at  TEXT NOT NULL
  );
  CREATE INDEX events_work ON events(work_id, date);

  CREATE TABLE documents (
    id             TEXT PRIMARY KEY,
    kind           TEXT NOT NULL,
    title          TEXT NOT NULL,
    path           TEXT NOT NULL,
    work_id        TEXT REFERENCES works(id) ON DELETE CASCADE,
    item_id        TEXT,
    consignment_id TEXT REFERENCES consignments(id) ON DELETE CASCADE,
    sale_id        TEXT REFERENCES sales(id) ON DELETE CASCADE,
    created_at     TEXT NOT NULL
  );
  CREATE INDEX documents_work ON documents(work_id);
  CREATE INDEX documents_consignment ON documents(consignment_id);
  CREATE INDEX documents_sale ON documents(sale_id);

  INSERT INTO settings (key, value) VALUES ('revision', '0');
  `,
];

/** Splits a migration script into statements (no semicolons inside strings). */
export function splitSql(script: string): Stmt[] {
  return script
    .split(/;\s*(?:\n|$)/)
    .map((s) =>
      s
        .split('\n')
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
        .trim(),
    )
    .filter(Boolean)
    .map((sql) => ({ sql }));
}

export const SCHEMA_VERSION = MIGRATIONS.length;
