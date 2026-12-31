-- Additive only: old rows remain null, never invent image descriptions.
ALTER TABLE blog_uploads ADD COLUMN alt_text TEXT CHECK(alt_text IS NULL OR (photo=1 AND length(alt_text) BETWEEN 1 AND 300));
