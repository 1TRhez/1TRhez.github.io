CREATE TABLE daily_views (
  day TEXT NOT NULL,
  path TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0 CHECK (total >= 0),
  PRIMARY KEY (day, path)
);

-- Empty path marks the beginning of coverage, never an article or a visit.
INSERT INTO daily_views(day, path, total) VALUES (date('now', '+8 hours'), '', 0);
