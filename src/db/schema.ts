import { CANCELLED_BY, PHOTO_KIND, ROLE, ROOF_TYPE, STATUS } from '../constants.ts'

const list = (values: Record<string, string>) =>
  Object.values(values)
    .map((v) => `'${v}'`)
    .join(', ')

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  login         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN (${list(ROLE)})),
  name          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS requests (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  client_name         TEXT NOT NULL,
  phone               TEXT NOT NULL,
  address             TEXT NOT NULL,
  roof_type           TEXT NOT NULL CHECK (roof_type IN (${list(ROOF_TYPE)})),
  roof_type_other     TEXT,
  description         TEXT NOT NULL,
  desired_date        TEXT NOT NULL,
  is_urgent           INTEGER NOT NULL DEFAULT 0,
  consent             INTEGER NOT NULL CHECK (consent = 1),
  created_by_user_id  INTEGER REFERENCES users(id),
  created_at          TEXT NOT NULL,
  status              TEXT NOT NULL CHECK (status IN (${list(STATUS)})),
  inspector_id        INTEGER REFERENCES users(id),
  inspection_date     TEXT,
  missed_comment      TEXT,
  missed_at           TEXT,
  cancelled_by        TEXT CHECK (cancelled_by IN (${list(CANCELLED_BY)})),
  cancel_reason       TEXT,
  cancelled_at        TEXT,
  needs_repair        INTEGER,
  result_comment      TEXT,
  result_at           TEXT,
  result_corrected_at TEXT
);

CREATE INDEX IF NOT EXISTS requests_inspector_day ON requests (inspector_id, inspection_date);

CREATE TABLE IF NOT EXISTS photos (
  id         TEXT PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN (${list(PHOTO_KIND)})),
  mime       TEXT NOT NULL,
  size       INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
`
