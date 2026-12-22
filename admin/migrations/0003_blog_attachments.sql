CREATE TABLE IF NOT EXISTS blog_uploads (
 id TEXT PRIMARY KEY,
 post_id TEXT NOT NULL REFERENCES blog_posts(id),
 uploader_id TEXT NOT NULL REFERENCES blog_accounts(id),
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 200),
 mime TEXT NOT NULL,
 byte_length INTEGER NOT NULL CHECK(byte_length BETWEEN 1 AND 100000000),
 photo INTEGER NOT NULL CHECK(photo IN (0,1)),
 parts INTEGER NOT NULL CHECK(parts BETWEEN 1 AND 20),
 status TEXT NOT NULL DEFAULT 'uploading' CHECK(status IN ('uploading','pending','approved','rejected','deleting','removed')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(photo=0 OR (byte_length<=5000000 AND mime='image/webp' AND parts=1))
);
CREATE INDEX IF NOT EXISTS blog_upload_post ON blog_uploads(post_id,status,created_at);
CREATE INDEX IF NOT EXISTS blog_upload_owner ON blog_uploads(uploader_id,status,created_at);
CREATE TABLE IF NOT EXISTS blog_upload_parts (
 upload_id TEXT NOT NULL REFERENCES blog_uploads(id) ON DELETE CASCADE,
 part INTEGER NOT NULL CHECK(part BETWEEN 0 AND 19),
 byte_length INTEGER NOT NULL CHECK(byte_length BETWEEN 1 AND 5000000),
 stored INTEGER NOT NULL DEFAULT 0 CHECK(stored IN (0,1)),
 PRIMARY KEY(upload_id,part)
);
