CREATE TABLE release_probe_state (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  revision INTEGER NOT NULL,
  minute INTEGER NOT NULL,
  failures INTEGER NOT NULL CHECK (failures BETWEEN 0 AND 3),
  current_ok INTEGER NOT NULL CHECK (current_ok IN (0, 1)),
  baseline_ok INTEGER NOT NULL CHECK (baseline_ok IN (0, 1))
);
INSERT INTO release_probe_state VALUES (1, -1, -1, 0, 0, 0);
