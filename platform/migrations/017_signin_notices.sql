-- A private preview ends before recording begins. Once a completed movie
-- exists, the author can be away from Studio just like any other cloud take.
UPDATE jobs SET notified=true WHERE target='managed' AND controller IS NOT NULL AND state='completed';
ALTER TABLE jobs ADD COLUMN notice_result text CHECK (notice_result IN ('accepted','failed'));
DROP INDEX pending_notices;
CREATE INDEX pending_notices ON jobs(ordinal)
  WHERE NOT notified AND (assembly IS NOT NULL OR (target='managed' AND (controller IS NULL OR state='completed')));
