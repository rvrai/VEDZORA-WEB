ALTER TABLE blog_uploads ADD COLUMN request_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS blog_upload_request_key ON blog_uploads(post_id,uploader_id,request_key) WHERE request_key IS NOT NULL;