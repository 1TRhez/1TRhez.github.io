CREATE TABLE comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  path TEXT NOT NULL,
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_ms INTEGER NOT NULL,
  location TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('approved', 'pending', 'spam')),
  reply TEXT NOT NULL DEFAULT ''
);

CREATE INDEX comments_public ON comments(path, status, id DESC);
CREATE INDEX comments_queue ON comments(status, id DESC);
CREATE INDEX comments_rate ON comments(ip_hash, created_ms);
