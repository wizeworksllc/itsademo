-- One short-lived reservation per browser. Only the linked Workspace tab
-- knows the matching nonce. Deleting either credential invalidates the grant.
ALTER TABLE mcp_requests ADD COLUMN unattended boolean NOT NULL DEFAULT false;
CREATE TABLE browser_approvals (
  device text PRIMARY KEY REFERENCES browser_devices(id) ON DELETE CASCADE,
  connection text NOT NULL REFERENCES mcp_connections(id) ON DELETE CASCADE,
  workspace text NOT NULL, project text NOT NULL, version integer NOT NULL,
  nonce_hash text NOT NULL, expires bigint NOT NULL, seen bigint NOT NULL,
  ticket text UNIQUE REFERENCES mcp_requests(ticket) ON DELETE CASCADE,
  FOREIGN KEY (workspace,project) REFERENCES projects(workspace,id) ON DELETE CASCADE
);
