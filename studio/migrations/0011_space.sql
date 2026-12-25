CREATE TABLE space_entries (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, version INTEGER NOT NULL,
  visible INTEGER NOT NULL CHECK (visible IN (0,1)),
  publish_ms INTEGER NOT NULL, updated_ms INTEGER NOT NULL, payload TEXT NOT NULL
);
CREATE INDEX space_feed ON space_entries(kind, visible, publish_ms DESC, id);
CREATE TABLE space_likes (
  target TEXT NOT NULL, visitor TEXT NOT NULL, PRIMARY KEY(target,visitor)
) WITHOUT ROWID;
