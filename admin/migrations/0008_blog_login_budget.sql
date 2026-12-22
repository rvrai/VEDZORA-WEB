-- Durable login/resend budget; edge limits alone are best-effort and per-location.
CREATE TABLE IF NOT EXISTS blog_login_budget(
 key_hash TEXT PRIMARY KEY CHECK(length(key_hash)=64),
 attempts INTEGER NOT NULL CHECK(attempts BETWEEN 1 AND 5),
 expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS blog_login_budget_expiry ON blog_login_budget(expires_at);
