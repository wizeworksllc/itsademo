-- Cloud takes that nobody watched live now email their author once too.
-- Takes that ended before this release count as told.
UPDATE jobs SET notified=true WHERE assembly IS NULL
  AND state IN ('completed','failed','interrupted','cancelled','declined','saved','trashed','deleted');
DROP INDEX pending_export_notices;
CREATE INDEX pending_notices ON jobs(ordinal)
  WHERE NOT notified AND (assembly IS NOT NULL OR (target='managed' AND controller IS NULL));

-- The one public still frame of an emailed video. See previews.mjs. Only a
-- hash of the link's random part is kept.
CREATE TABLE previews (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  workspace text NOT NULL, job text NOT NULL UNIQUE REFERENCES jobs(id),
  media_id text NOT NULL, image bytea NOT NULL CHECK (octet_length(image) BETWEEN 1 AND 1048576),
  created bigint NOT NULL
);
