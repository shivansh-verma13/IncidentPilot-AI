CREATE TABLE self_operators (user_id TEXT PRIMARY KEY REFERENCES account_users(id));
INSERT INTO self_operators(user_id) SELECT id FROM account_users WHERE username='shivansh_ip';
CREATE TABLE self_controls (name TEXT PRIMARY KEY, enabled INTEGER NOT NULL, revision INTEGER NOT NULL, last_action TEXT);
INSERT INTO self_controls(name,enabled,revision) VALUES('cloud_ai',1,0);
CREATE TABLE self_actions (
 id TEXT PRIMARY KEY, operator_id TEXT NOT NULL REFERENCES account_users(id),
 target INTEGER NOT NULL, prior INTEGER NOT NULL, base_revision INTEGER NOT NULL,
 rollback_of TEXT, reason TEXT NOT NULL, baseline TEXT NOT NULL,
 stage TEXT NOT NULL, created INTEGER NOT NULL, approved INTEGER, applied INTEGER, verification TEXT
);
CREATE INDEX self_actions_created ON self_actions(created DESC);
