CREATE TABLE ai_investigation_cache (incident TEXT PRIMARY KEY, expires INTEGER NOT NULL, result TEXT);
CREATE TABLE api_signal_samples (minute INTEGER PRIMARY KEY, requests INTEGER NOT NULL, errors INTEGER NOT NULL);
