CREATE TABLE cap_entries (key TEXT PRIMARY KEY, expires INTEGER NOT NULL);
CREATE INDEX cap_expiry ON cap_entries(expires);
