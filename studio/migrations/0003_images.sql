CREATE TABLE images (
  id TEXT PRIMARY KEY,
  size INTEGER NOT NULL CHECK (size BETWEEN 1 AND 524288),
  data BLOB NOT NULL CHECK (length(data) = size),
  created_ms INTEGER NOT NULL
);
CREATE INDEX image_sizes ON images(size);
