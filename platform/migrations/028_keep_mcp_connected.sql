-- Only an explicit OAuth consent can opt into a rolling idle deadline.
ALTER TABLE mcp_connections ADD COLUMN keep_connected boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT keep_connected_requires_oauth CHECK (NOT keep_connected OR (client IS NOT NULL AND fingerprint IS NULL));
