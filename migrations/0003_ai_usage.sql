CREATE TABLE ai_usage (
  day INTEGER NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  requests INTEGER NOT NULL,
  PRIMARY KEY (day, user_id)
);
