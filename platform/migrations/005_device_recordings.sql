-- Null storage preserves the original Forma contract for existing jobs.
ALTER TABLE jobs
  ADD COLUMN storage text CHECK (storage IN ('local','workspace')),
  ADD COLUMN profile boolean NOT NULL DEFAULT false,
  DROP CONSTRAINT jobs_state_check,
  ADD CHECK (state IN ('queued','awaiting','declined','preparing','recording',
    'rendering','uploading','cancelling','cancelled','completed','interrupted','failed','saved')),
  ADD CHECK (storage IS NULL OR (target='device' AND device IS NOT NULL)),
  ADD CHECK (NOT profile OR storage IS NOT NULL),
  ADD CHECK (state NOT IN ('awaiting','declined') OR storage IS NOT NULL),
  ADD CHECK (state <> 'saved' OR storage IS NOT DISTINCT FROM 'local'),
  ADD CHECK (storage IS DISTINCT FROM 'local' OR state NOT IN ('uploading','completed'));
