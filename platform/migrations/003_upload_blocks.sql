-- Null block size identifies completed recordings from protocol 1.
ALTER TABLE recording_files
  ADD COLUMN block_size integer CHECK (block_size > 0),
  ADD COLUMN movie_sha text,
  ADD COLUMN block_hashes text[] NOT NULL DEFAULT '{}';
CREATE UNIQUE INDEX one_upload_per_job ON recording_files(job) WHERE block_size IS NOT NULL;
