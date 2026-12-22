CREATE TABLE release_history (
  revision INTEGER PRIMARY KEY,
  active TEXT NOT NULL CHECK (active IN ('current', 'baseline')),
  actor TEXT NOT NULL,
  reason TEXT NOT NULL,
  changed_at INTEGER NOT NULL
);
INSERT INTO release_history (revision, active, actor, reason, changed_at)
VALUES (0, 'current', 'system', 'Initial release selection', unixepoch() * 1000);
