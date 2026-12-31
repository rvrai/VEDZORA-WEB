-- Only backfill rows carry the transactional reservation audit marker.
-- Protect rollback to any code using generic moderation; no destructive rollback.
CREATE TRIGGER blog_cover_backfill_approve_guard
BEFORE UPDATE OF status ON blog_uploads
WHEN NEW.status='approved'
 AND EXISTS(SELECT 1 FROM blog_audit a WHERE a.target_type='attachment' AND a.target_id=OLD.id AND a.actor_id=OLD.uploader_id AND a.event='cover_backfill_reserved')
 AND (
  OLD.status<>'pending'
  OR NOT EXISTS(SELECT 1 FROM blog_posts p WHERE p.id=OLD.post_id AND p.status='published')
  OR NOT EXISTS(SELECT 1 FROM blog_audit a WHERE a.target_type='attachment' AND a.target_id=OLD.id AND a.actor_id=OLD.uploader_id AND a.event='cover_backfill_approved' AND a.before_status='pending' AND a.after_status='approved')
 )
BEGIN
 SELECT RAISE(ABORT,'Dedicated published cover approval required');
END;
