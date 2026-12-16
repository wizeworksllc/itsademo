-- The worker claim is the start of browser use. Job updates, cancellation
-- and publication must never move this timestamp. No estimates for old jobs.
ALTER TABLE jobs ADD COLUMN cloud_started bigint;
CREATE INDEX account_cloud_starts ON jobs(author,cloud_started DESC)
  WHERE target='managed' AND assembly IS NULL AND cloud_started IS NOT NULL;
CREATE INDEX account_cloud_waiting ON jobs(author,ordinal)
  WHERE target='managed' AND assembly IS NULL AND state='queued';
