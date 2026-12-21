CREATE TABLE account_users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, created INTEGER NOT NULL);
CREATE TABLE account_credentials (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES account_users(id), public_key TEXT NOT NULL, counter INTEGER NOT NULL, transports TEXT NOT NULL);
CREATE TABLE account_challenges (id TEXT PRIMARY KEY, kind TEXT NOT NULL, username TEXT NOT NULL, user_id TEXT NOT NULL, challenge TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE account_sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES account_users(id), expires INTEGER NOT NULL);
CREATE TABLE account_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE workspace_incidents (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES account_users(id), title TEXT NOT NULL, service TEXT NOT NULL, evidence TEXT NOT NULL, proposal TEXT NOT NULL DEFAULT '', stage TEXT NOT NULL DEFAULT 'open', verification TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE INDEX workspace_owner ON workspace_incidents(user_id,created);
CREATE INDEX challenge_expiry ON account_challenges(expires);
CREATE INDEX session_expiry ON account_sessions(expires);
