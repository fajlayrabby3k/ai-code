CREATE TABLE users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','user'))
);
CREATE UNIQUE INDEX one_admin ON users(role) WHERE role = 'admin';
CREATE TABLE invites (
  hash TEXT PRIMARY KEY, expires INTEGER NOT NULL, used_by TEXT UNIQUE REFERENCES users(id)
);
CREATE TABLE sessions (
  hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
);
CREATE TABLE projects (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX projects_owner ON projects(owner_id);
CREATE TABLE messages (
  id INTEGER PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id),
  role TEXT NOT NULL CHECK(role IN ('user','assistant')), body TEXT NOT NULL
);
CREATE INDEX messages_project ON messages(project_id,id);
CREATE TABLE files (
  project_id TEXT NOT NULL REFERENCES projects(id), path TEXT NOT NULL,
  object_key TEXT NOT NULL, version TEXT NOT NULL,
  PRIMARY KEY(project_id,path)
);
CREATE TABLE guidance (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('rule','example','reference')),
  title TEXT NOT NULL, body TEXT NOT NULL, shared INTEGER NOT NULL CHECK(shared IN (0,1)),
  object_key TEXT
);
CREATE TABLE auth_limits (
  source TEXT PRIMARY KEY, window INTEGER NOT NULL, attempts INTEGER NOT NULL
);
