-- Approval pins both the exact script revision and the allowed origin set.
ALTER TABLE jobs ADD COLUMN live text,
  ADD COLUMN live_blocked boolean NOT NULL DEFAULT false,
  ADD CHECK (NOT live_blocked OR (live IS NOT NULL AND state='failed')),
  ADD CHECK (live IS NULL OR
    (live ~ '^[0-9a-f]{64}$' AND target='managed' AND device IS NULL
     AND storage IS NULL AND snapshot IS NULL AND NOT profile AND assembly IS NULL));
