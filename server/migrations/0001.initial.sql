CREATE TABLE IF NOT EXISTS app_config (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT    PRIMARY KEY,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS clients (
  id           TEXT    PRIMARY KEY,
  name         TEXT    NOT NULL,
  token_hash   TEXT    NOT NULL UNIQUE,
  created_at   INTEGER NOT NULL,
  last_seen_at INTEGER,
  revoked_at   INTEGER
);

CREATE TABLE IF NOT EXISTS visits (
  id              INTEGER PRIMARY KEY,
  client_id       TEXT    NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  local_id        INTEGER NOT NULL,
  domain          TEXT    NOT NULL,
  url             TEXT    NOT NULL,
  title           TEXT    NOT NULL DEFAULT '',
  opened_at       INTEGER NOT NULL,
  closed_at       INTEGER,
  parent_visit_id INTEGER REFERENCES visits(id) ON DELETE SET NULL,
  synced_at       INTEGER NOT NULL,
  UNIQUE(client_id, local_id)
);

CREATE INDEX IF NOT EXISTS idx_visits_opened_at   ON visits(opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_visits_domain_time ON visits(domain, opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_visits_parent      ON visits(parent_visit_id);

CREATE TABLE IF NOT EXISTS focus_spans (
  id         INTEGER PRIMARY KEY,
  client_id  TEXT    NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  local_id   INTEGER NOT NULL,
  visit_id   INTEGER NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  domain     TEXT    NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at   INTEGER NOT NULL,
  UNIQUE(client_id, local_id)
);

CREATE INDEX IF NOT EXISTS idx_spans_visit       ON focus_spans(visit_id);
CREATE INDEX IF NOT EXISTS idx_spans_started_at  ON focus_spans(started_at);
CREATE INDEX IF NOT EXISTS idx_spans_domain_time ON focus_spans(domain, started_at);

CREATE TABLE IF NOT EXISTS pages (
  visit_id    INTEGER PRIMARY KEY REFERENCES visits(id) ON DELETE CASCADE,
  title       TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  markdown    TEXT NOT NULL DEFAULT '',
  content     TEXT NOT NULL DEFAULT '',
  dom_path    TEXT
);

CREATE VIRTUAL TABLE IF NOT EXISTS pages_fts USING fts5(
  title,
  description,
  markdown,
  content='pages',
  content_rowid='visit_id',
  tokenize='porter unicode61'
);

CREATE TRIGGER IF NOT EXISTS pages_ai AFTER INSERT ON pages BEGIN
  INSERT INTO pages_fts(rowid, title, description, markdown)
  VALUES (new.visit_id, new.title, new.description, new.markdown);
END;

CREATE TRIGGER IF NOT EXISTS pages_ad AFTER DELETE ON pages BEGIN
  INSERT INTO pages_fts(pages_fts, rowid, title, description, markdown)
  VALUES ('delete', old.visit_id, old.title, old.description, old.markdown);
END;

CREATE TRIGGER IF NOT EXISTS pages_au AFTER UPDATE ON pages BEGIN
  INSERT INTO pages_fts(pages_fts, rowid, title, description, markdown)
  VALUES ('delete', old.visit_id, old.title, old.description, old.markdown);
  INSERT INTO pages_fts(rowid, title, description, markdown)
  VALUES (new.visit_id, new.title, new.description, new.markdown);
END;

CREATE TABLE IF NOT EXISTS screenshots (
  visit_id   INTEGER PRIMARY KEY REFERENCES visits(id) ON DELETE CASCADE,
  file_path  TEXT    NOT NULL,
  mime_type  TEXT    NOT NULL DEFAULT 'image/jpeg',
  byte_size  INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
