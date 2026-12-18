-- Preserve the scenario assembly under the empty key. Each source can also
-- have a separate edit with independent optimistic concurrency.
ALTER TABLE project_cuts ADD COLUMN cut_id text NOT NULL DEFAULT '';
ALTER TABLE project_cuts DROP CONSTRAINT project_cuts_pkey;
ALTER TABLE project_cuts ADD PRIMARY KEY(workspace,project,cut_id);
ALTER TABLE jobs ADD COLUMN edit_source text;

CREATE TABLE edit_assets (
  workspace text NOT NULL, project text NOT NULL,
  digest text NOT NULL, kind text NOT NULL CHECK(kind IN ('audio','image')),
  media_id text NOT NULL, bytes integer NOT NULL CHECK(bytes BETWEEN 1 AND 33554432),
  added timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace,project,digest,kind),
  FOREIGN KEY(workspace,project) REFERENCES projects(workspace,id) ON DELETE CASCADE
);
