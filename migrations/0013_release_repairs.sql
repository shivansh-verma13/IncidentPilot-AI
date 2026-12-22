-- Retain the most recent diagnosis and the count of attempts for each automatic rollback.
CREATE TABLE release_repair_state (
  revision INTEGER PRIMARY KEY,
  minute INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  diagnosis TEXT NOT NULL,
  baseline TEXT NOT NULL,
  candidate TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('native', 'assets', 'none')),
  successes INTEGER NOT NULL CHECK (successes BETWEEN 0 AND 5)
);
