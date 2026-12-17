ALTER TABLE workspaces ADD COLUMN trash_days integer NOT NULL DEFAULT 30
  CHECK (trash_days IN (7,30,90));

-- Keep the job for request deduplication and cloud start accounting after
-- the files are gone. Only completed and recoverable jobs own published files.
ALTER TABLE jobs
  DROP CONSTRAINT jobs_state_check,
  DROP CONSTRAINT jobs_check1,
  ADD COLUMN purge_at bigint,
  ADD COLUMN media_full boolean NOT NULL DEFAULT false CHECK (NOT media_full OR state='failed'),
  ADD COLUMN media_version integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT jobs_state_check CHECK (state IN ('queued','awaiting','declined','preparing','recording',
    'rendering','uploading','cancelling','cancelled','completed','interrupted','failed','saved','trashed','deleted')),
  ADD CONSTRAINT published_media CHECK ((state IN ('completed','trashed')) = (media_id IS NOT NULL)),
  ADD CHECK ((state='trashed') = (purge_at IS NOT NULL)),
  ADD CHECK (state NOT IN ('trashed','deleted') OR (lease IS NULL AND storage IS DISTINCT FROM 'local'));

CREATE INDEX trash_expiry ON jobs(purge_at) WHERE state='trashed';
CREATE INDEX workspace_media ON jobs(workspace,state,ordinal DESC) WHERE media_id IS NOT NULL;
CREATE INDEX workspace_file_sizes ON recording_files(workspace);
