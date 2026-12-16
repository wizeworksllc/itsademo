-- The cut and the walkthrough are independently versioned documents.
CREATE TABLE project_cuts (
  workspace text NOT NULL, project text NOT NULL,
  version integer NOT NULL CHECK (version>0), plan json NOT NULL,
  PRIMARY KEY (workspace,project),
  FOREIGN KEY (workspace,project) REFERENCES projects(workspace,id)
);
ALTER TABLE jobs ADD COLUMN assembly json;
CREATE INDEX project_recordings ON jobs(workspace,project_id,ordinal DESC)
  WHERE state='completed' AND assembly IS NULL;
