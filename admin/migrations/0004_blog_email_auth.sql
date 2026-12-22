-- Session handles are high-entropy opaque values; persist only their SHA-256 digest.
CREATE TABLE IF NOT EXISTS blog_email_sessions(
 token_hash TEXT PRIMARY KEY CHECK(length(token_hash)=64),
 issuer TEXT NOT NULL,
 subject TEXT NOT NULL,
 email TEXT NOT NULL CHECK(length(email) BETWEEN 3 AND 254),
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL CHECK(expires_at>created_at)
);
CREATE INDEX IF NOT EXISTS blog_email_sessions_expiry ON blog_email_sessions(expires_at);
CREATE INDEX IF NOT EXISTS blog_email_sessions_identity ON blog_email_sessions(issuer,subject,expires_at DESC);
CREATE TABLE IF NOT EXISTS blog_email_budget(
 day TEXT PRIMARY KEY CHECK(length(day)=10),
 attempts INTEGER NOT NULL CHECK(attempts BETWEEN 1 AND 80)
);
