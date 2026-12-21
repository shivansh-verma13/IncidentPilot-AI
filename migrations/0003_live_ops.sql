CREATE TABLE IF NOT EXISTS live_webhooks (
 digest TEXT PRIMARY KEY, received INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS live_incidents (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL, title TEXT NOT NULL,
 level TEXT NOT NULL, status TEXT NOT NULL, last_seen INTEGER NOT NULL, received INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS live_actions (
 id TEXT PRIMARY KEY, incident_id TEXT NOT NULL, action_key TEXT NOT NULL,
 stage TEXT NOT NULL, proposed_by TEXT NOT NULL, approved_by TEXT,
 baseline TEXT NOT NULL, created INTEGER NOT NULL, dispatched INTEGER, verification TEXT
);
CREATE TABLE IF NOT EXISTS ops_audit (
 id TEXT PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS live_actions_incident ON live_actions(incident_id,created);
