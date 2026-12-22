-- Dedicated owner console sessions and revisioned public content.
CREATE TABLE IF NOT EXISTS site_admin_sessions (
 token_hash TEXT PRIMARY KEY CHECK(length(token_hash)=64),
 issuer TEXT NOT NULL,
 subject TEXT NOT NULL,
 email TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL CHECK(expires_at>created_at)
);
CREATE INDEX IF NOT EXISTS site_admin_session_expiry ON site_admin_sessions(expires_at);
CREATE TABLE IF NOT EXISTS site_content_state (
 id INTEGER PRIMARY KEY CHECK(id=1),
 draft TEXT NOT NULL,
 published TEXT,
 revision INTEGER NOT NULL CHECK(revision>0),
 published_revision INTEGER,
 actor TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('save','publish','rollback')),
 changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS site_content_history (
 revision INTEGER PRIMARY KEY,
 draft TEXT NOT NULL,
 published TEXT,
 published_revision INTEGER,
 actor TEXT NOT NULL,
 action TEXT NOT NULL,
 changed_at TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS site_content_insert_history AFTER INSERT ON site_content_state BEGIN
 INSERT INTO site_content_history(revision,draft,published,published_revision,actor,action,changed_at)
 VALUES(NEW.revision,NEW.draft,NEW.published,NEW.published_revision,NEW.actor,NEW.action,NEW.changed_at);
END;
CREATE TRIGGER IF NOT EXISTS site_content_update_history AFTER UPDATE ON site_content_state BEGIN
 INSERT INTO site_content_history(revision,draft,published,published_revision,actor,action,changed_at)
 VALUES(NEW.revision,NEW.draft,NEW.published,NEW.published_revision,NEW.actor,NEW.action,NEW.changed_at);
END;
CREATE INDEX IF NOT EXISTS site_content_published_history ON site_content_history(published_revision);
CREATE INDEX IF NOT EXISTS site_admin_sessions_identity ON site_admin_sessions(issuer,subject,created_at);
