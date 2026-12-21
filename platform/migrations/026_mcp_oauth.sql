-- Assistants that sign in with OAuth register themselves. Only a hash of a
-- client secret survives registration. Public clients have no secret.
CREATE TABLE oauth_clients (
  id text PRIMARY KEY, name text NOT NULL, redirect_uris text[] NOT NULL,
  auth_method text NOT NULL, secret_hash text,
  created bigint NOT NULL, last_used bigint NOT NULL
);

-- A sign-in waits here for the owner's decision in Workspace.
CREATE TABLE oauth_requests (
  id text PRIMARY KEY, client text NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  redirect_uri text NOT NULL, challenge text NOT NULL, state text,
  scope text[] NOT NULL, expires bigint NOT NULL
);
CREATE INDEX oauth_requests_by_expiry ON oauth_requests(expires);

-- A code is single use and bound to its client, return address, PKCE
-- challenge and the grant the owner approved.
CREATE TABLE oauth_codes (
  hash text PRIMARY KEY, client text NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  redirect_uri text NOT NULL, challenge text NOT NULL,
  workspace text NOT NULL, owner_id text NOT NULL, permissions text[] NOT NULL,
  days integer NOT NULL, expires bigint NOT NULL,
  FOREIGN KEY (workspace,owner_id) REFERENCES members(workspace,user_id) ON DELETE CASCADE
);

-- An OAuth grant is an ordinary connection: the access token fingerprint
-- rotates hourly and the refresh token rotates on each use.
ALTER TABLE mcp_connections
  ADD COLUMN client text REFERENCES oauth_clients(id) ON DELETE CASCADE,
  ADD COLUMN refresh_fingerprint text UNIQUE,
  ADD COLUMN previous_refresh text UNIQUE,
  ADD COLUMN access_expires bigint;
