-- Access and refresh tokens are independently random, only hashes are stored.
ALTER TABLE blog_email_sessions ADD COLUMN refresh_hash TEXT;
ALTER TABLE blog_email_sessions ADD COLUMN refresh_expires_at INTEGER;
ALTER TABLE blog_email_sessions ADD COLUMN previous_refresh_hash TEXT;
CREATE INDEX IF NOT EXISTS blog_email_previous_refresh_hash ON blog_email_sessions(previous_refresh_hash) WHERE previous_refresh_hash IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS blog_email_refresh_hash ON blog_email_sessions(refresh_hash) WHERE refresh_hash IS NOT NULL;