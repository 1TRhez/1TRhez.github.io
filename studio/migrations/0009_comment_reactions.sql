CREATE TABLE comment_reactions (
  comment_id INTEGER NOT NULL,
  ip_hash TEXT NOT NULL,
  value INTEGER NOT NULL CHECK (value IN (-1, 1)),
  created_ms INTEGER NOT NULL,
  PRIMARY KEY (comment_id, ip_hash)
);
