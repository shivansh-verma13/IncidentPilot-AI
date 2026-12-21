CREATE TABLE IF NOT EXISTS showcase_cache (
 key TEXT PRIMARY KEY, next_refresh INTEGER NOT NULL, payload TEXT
);
