-- A browser advertises availability. Its key cannot claim runner jobs.
CREATE TABLE browser_devices (
  id text PRIMARY KEY, workspace text NOT NULL, owner_id text NOT NULL,
  name text NOT NULL, token_hash text UNIQUE NOT NULL, last_seen bigint NOT NULL,
  request_id text UNIQUE, project text, version integer, expires bigint,
  FOREIGN KEY (workspace,owner_id) REFERENCES members(workspace,user_id) ON DELETE CASCADE,
  FOREIGN KEY (workspace,project) REFERENCES projects(workspace,id) ON DELETE CASCADE
);
CREATE INDEX browser_devices_owner ON browser_devices(workspace,owner_id);
