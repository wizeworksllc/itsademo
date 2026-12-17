-- Applications organize sites. Recording permissions remain project-scoped.
CREATE TABLE studio_sites (
  workspace text REFERENCES workspaces(id), origin text NOT NULL,
  name text NOT NULL, environment text NOT NULL,
  PRIMARY KEY (workspace,origin)
);
CREATE TABLE studio_versions (
  workspace text NOT NULL, project text NOT NULL, version integer NOT NULL,
  draft json NOT NULL, saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace,project,version),
  FOREIGN KEY (workspace,project) REFERENCES projects(workspace,id)
);
