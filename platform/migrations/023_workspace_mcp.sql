-- A connection belongs to one verified member in one workspace. Only a
-- fingerprint survives creation. Removing the member also removes the grant.
CREATE TABLE mcp_connections (
  id text PRIMARY KEY, workspace text NOT NULL, owner_id text NOT NULL,
  name text NOT NULL, fingerprint text UNIQUE NOT NULL, permissions text[] NOT NULL,
  created bigint NOT NULL, expires bigint NOT NULL, last_used bigint,
  FOREIGN KEY (workspace,owner_id) REFERENCES members(workspace,user_id) ON DELETE CASCADE
);
CREATE INDEX mcp_by_owner ON mcp_connections(workspace,owner_id);

-- Device requests and video uploads use different IDs. Keep the explicit
-- association, so a newer recording of the same scenario cannot replace it.
CREATE TABLE mcp_requests (
  connection text NOT NULL REFERENCES mcp_connections(id) ON DELETE CASCADE,
  request text NOT NULL, workspace text NOT NULL, project text NOT NULL,
  version integer NOT NULL, device text NOT NULL, kind text NOT NULL,
  ticket text UNIQUE NOT NULL, created bigint NOT NULL, opened bigint,
  cancelled boolean NOT NULL DEFAULT false, job text UNIQUE,
  PRIMARY KEY (connection,request),
  FOREIGN KEY (workspace,project) REFERENCES projects(workspace,id) ON DELETE CASCADE,
  FOREIGN KEY (workspace,job) REFERENCES jobs(workspace,id) ON DELETE CASCADE
);
