CREATE TABLE quote_archives (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('custom','shipping')),
  created_at INTEGER NOT NULL,
  item_count INTEGER NOT NULL CHECK(item_count BETWEEN 1 AND 25),
  pdf BLOB NOT NULL CHECK(length(pdf) BETWEEN 100 AND 1800000)
);

CREATE INDEX quote_archives_recent ON quote_archives(created_at DESC, id DESC);
CREATE INDEX custom_requests_created ON custom_requests(created_at, id);
