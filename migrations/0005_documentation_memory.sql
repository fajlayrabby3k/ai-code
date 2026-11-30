CREATE TABLE documentation_memory (
  url TEXT PRIMARY KEY,
  topic TEXT NOT NULL,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  updated_at INTEGER,
  refresh_after INTEGER NOT NULL
);
