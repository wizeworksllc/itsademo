-- A pending request becomes a grant only after both parties confirm.
CREATE TABLE device_links (
  id text PRIMARY KEY, name text NOT NULL,
  code_hash text UNIQUE, poll_hash text UNIQUE, expires bigint NOT NULL,
  workspace text, owner_id text, token_hash text UNIQUE,
  last_seen bigint, revoked boolean NOT NULL DEFAULT false,
  FOREIGN KEY (workspace,owner_id) REFERENCES members(workspace,user_id) ON DELETE CASCADE,
  CHECK ((workspace IS NULL) = (owner_id IS NULL)),
  CHECK (token_hash IS NULL OR (workspace IS NOT NULL AND poll_hash IS NULL AND NOT revoked))
);
CREATE INDEX workspace_devices ON device_links(workspace) WHERE token_hash IS NOT NULL;
