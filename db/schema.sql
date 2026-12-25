-- Pro Laser Medical: D1 schema. Safe to run again (IF NOT EXISTS).
-- Every app record (centers, products, txns...) is one row; data is the record as JSON.
-- Derived numbers (stock, cash, debts) are never stored: the app computes them.
CREATE TABLE IF NOT EXISTS records (
  kind    TEXT    NOT NULL,            -- settings | centers | engineers | products | partners | capital | txns
  id      TEXT    NOT NULL,
  data    TEXT,                        -- JSON; NULL when deleted
  updated INTEGER NOT NULL,            -- server time (ms) of the last write, used for sync
  deleted INTEGER NOT NULL DEFAULT 0,  -- 1 = tombstone, so other devices learn about the delete
  by      TEXT,                        -- user who made the last change
  PRIMARY KEY (kind, id)
);
CREATE INDEX IF NOT EXISTS records_updated ON records (updated, kind, id);

-- Sign-in. Passwords are stored as PBKDF2-SHA256 hashes only (scripts/add-user.mjs).
CREATE TABLE IF NOT EXISTS users (
  name    TEXT PRIMARY KEY,
  salt    TEXT    NOT NULL,
  hash    TEXT    NOT NULL,
  iter    INTEGER NOT NULL,
  created INTEGER NOT NULL
);
-- Sessions: only the SHA-256 of the cookie token is stored.
CREATE TABLE IF NOT EXISTS sessions (
  token   TEXT PRIMARY KEY,
  name    TEXT    NOT NULL,
  expires INTEGER NOT NULL,
  created INTEGER NOT NULL
);
-- Failed sign-in counters (per user name and per IP) for a temporary lock-out.
CREATE TABLE IF NOT EXISTS login_fail (
  key   TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  until INTEGER NOT NULL
);
