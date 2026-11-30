ALTER TABLE invites ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('admin','user'));
ALTER TABLE invites ADD COLUMN email TEXT;
