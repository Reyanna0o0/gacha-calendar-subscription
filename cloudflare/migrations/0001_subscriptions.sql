CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  edit_hash TEXT NOT NULL,
  read_token TEXT NOT NULL,
  preferences TEXT NOT NULL CHECK(json_valid(preferences)),
  revision INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS profiles (
  key TEXT PRIMARY KEY,
  payload TEXT NOT NULL CHECK(json_valid(payload)),
  checked_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sync_status (
  id INTEGER PRIMARY KEY CHECK(id=1),
  completed_at INTEGER NOT NULL,
  profile_count INTEGER NOT NULL
);
