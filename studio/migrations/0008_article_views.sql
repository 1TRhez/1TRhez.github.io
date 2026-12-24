CREATE TABLE article_views (
  path TEXT PRIMARY KEY,
  total INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE view_windows (
  visitor TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  expires_ms INTEGER NOT NULL
);
CREATE INDEX view_expiry ON view_windows(expires_ms);
