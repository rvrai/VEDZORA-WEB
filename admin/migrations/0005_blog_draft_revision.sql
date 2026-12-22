-- Optimistic revisions prevent competing edits from silently overwriting one another.
ALTER TABLE blog_posts ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0);
CREATE INDEX IF NOT EXISTS blog_comment_recent_author ON blog_comments(post_id,author_id,parent_id,created_at DESC);
