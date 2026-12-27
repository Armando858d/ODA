-- Dedicated notification queue. No changes to checkout or quote records.
CREATE TABLE IF NOT EXISTS artban_push_devices (
  id TEXT PRIMARY KEY,
  endpoint TEXT NOT NULL UNIQUE,
  subscription TEXT NOT NULL,
  started INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS artban_push_jobs (
  device TEXT NOT NULL REFERENCES artban_push_devices(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  event_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  available_at INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  finished INTEGER,
  PRIMARY KEY(device,kind,event_id)
);
CREATE INDEX IF NOT EXISTS artban_push_due ON artban_push_jobs(finished,available_at);
CREATE INDEX IF NOT EXISTS artban_push_age ON artban_push_jobs(created_at);
CREATE INDEX IF NOT EXISTS artban_push_requests_created ON custom_requests(created_at);
CREATE TABLE IF NOT EXISTS artban_push_clock (
  id INTEGER PRIMARY KEY CHECK(id=1),
  tick INTEGER NOT NULL
);
