-- Managed site copies use fresh browsers and workspace uploads only.
ALTER TABLE jobs ADD COLUMN snapshot text,
  ADD COLUMN site_blocked boolean NOT NULL DEFAULT false,
  ADD CHECK (NOT site_blocked OR (snapshot IS NOT NULL AND state='failed')),
  ADD CHECK (snapshot IS NULL OR
    (snapshot ~ '^[0-9a-f]{64}$' AND target='managed' AND device IS NULL
     AND storage IS NULL AND NOT profile AND assembly IS NULL));
