-- A saved permission does not by itself grant access to a tab. A live,
-- nonce-bound browser_approvals row is still required for every dispatch.
CREATE TABLE browser_trust (
  id text PRIMARY KEY,
  device text UNIQUE NOT NULL REFERENCES browser_devices(id) ON DELETE CASCADE,
  connection text NOT NULL REFERENCES mcp_connections(id) ON DELETE CASCADE,
  workspace text NOT NULL,
  scope text NOT NULL CHECK (scope IN ('scenario','device')),
  project text, version integer,
  CHECK ((scope='scenario' AND project IS NOT NULL AND version IS NOT NULL)
    OR (scope='device' AND project IS NULL AND version IS NULL)),
  FOREIGN KEY (workspace,project) REFERENCES projects(workspace,id) ON DELETE CASCADE
);
ALTER TABLE browser_approvals
  ADD COLUMN trust_id text REFERENCES browser_trust(id) ON DELETE CASCADE,
  ADD COLUMN linked_origin text;
