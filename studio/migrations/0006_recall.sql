ALTER TABLE comments ADD COLUMN recall_hash TEXT;
ALTER TABLE comments ADD COLUMN recalled INTEGER NOT NULL DEFAULT 0;
CREATE INDEX comments_recall ON comments(recall_hash, path, id);
