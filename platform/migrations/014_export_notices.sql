-- An export emails its author once when it finishes or stops. Jobs that
-- already exist count as told, so a deploy never mails old results.
ALTER TABLE jobs ADD COLUMN notified boolean NOT NULL DEFAULT false;
UPDATE jobs SET notified=true;
CREATE INDEX pending_export_notices ON jobs(ordinal) WHERE NOT notified AND assembly IS NOT NULL;
