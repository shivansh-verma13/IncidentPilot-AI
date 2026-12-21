CREATE TABLE account_access_keys (
  key_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES account_users(id),
  created INTEGER NOT NULL
);
