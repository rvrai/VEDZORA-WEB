PRAGMA foreign_keys = ON;

-- An external identity provider verifies sign-in; never store passwords here.
CREATE TABLE IF NOT EXISTS blog_accounts (
  id TEXT PRIMARY KEY,
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  display_name TEXT NOT NULL CHECK(length(display_name) BETWEEN 1 AND 80),
  state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','suspended')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(issuer,subject)
);

CREATE TABLE IF NOT EXISTS blog_posts (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES blog_accounts(id),
  slug TEXT NOT NULL UNIQUE CHECK(length(slug) BETWEEN 1 AND 100 AND slug NOT GLOB '*[^a-z0-9-]*'),
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 160),
  excerpt TEXT NOT NULL DEFAULT '' CHECK(length(excerpt) <= 320),
  body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 100000),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending','published','rejected','archived')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_at TEXT,
  CHECK(status <> 'published' OR published_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS blog_public_posts ON blog_posts(published_at DESC,id) WHERE status='published';
CREATE INDEX IF NOT EXISTS blog_author_posts ON blog_posts(author_id,created_at DESC);

CREATE TABLE IF NOT EXISTS blog_votes (
  post_id TEXT NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
  voter_id TEXT NOT NULL REFERENCES blog_accounts(id),
  vote INTEGER NOT NULL CHECK(vote IN (-1,1)),
  PRIMARY KEY(post_id,voter_id)
);
CREATE INDEX IF NOT EXISTS blog_votes_tally ON blog_votes(post_id,vote);

CREATE TABLE IF NOT EXISTS blog_comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES blog_accounts(id),
  parent_id TEXT,
  body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 4000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','visible','hidden','removed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(id,post_id),
  FOREIGN KEY(parent_id,post_id) REFERENCES blog_comments(id,post_id),
  CHECK(parent_id IS NULL OR parent_id <> id)
);
CREATE INDEX IF NOT EXISTS blog_comments_thread ON blog_comments(post_id,parent_id,status,created_at,id);

CREATE TRIGGER IF NOT EXISTS blog_comment_reply_one_level
BEFORE INSERT ON blog_comments WHEN NEW.parent_id IS NOT NULL
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM blog_comments WHERE id=NEW.parent_id AND post_id=NEW.post_id AND parent_id IS NULL AND status='visible'
  ) THEN RAISE(ABORT,'Replies need a top-level comment on the same post') END;
END;

CREATE TRIGGER IF NOT EXISTS blog_comment_parent_immutable
BEFORE UPDATE OF id,post_id,parent_id ON blog_comments
WHEN NEW.id IS NOT OLD.id OR NEW.post_id IS NOT OLD.post_id OR NEW.parent_id IS NOT OLD.parent_id
BEGIN
  SELECT RAISE(ABORT,'A published thread cannot be reparented');
END;

CREATE TABLE IF NOT EXISTS blog_audit (
 id TEXT PRIMARY KEY,
 actor_id TEXT NOT NULL REFERENCES blog_accounts(id),
 event TEXT NOT NULL,
 target_type TEXT NOT NULL CHECK(target_type IN ('post','comment','attachment')),
 target_id TEXT NOT NULL,
 before_status TEXT,
 after_status TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS blog_audit_target ON blog_audit(target_type,target_id,created_at DESC);
CREATE INDEX IF NOT EXISTS blog_posts_moderation ON blog_posts(status,updated_at DESC,id);
CREATE INDEX IF NOT EXISTS blog_comments_moderation ON blog_comments(status,created_at DESC,id);
