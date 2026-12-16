CREATE TABLE workspaces (
  id text PRIMARY KEY, name text NOT NULL
);
CREATE TABLE members (
  workspace text REFERENCES workspaces(id),
  user_id text REFERENCES "user"(id),
  role text NOT NULL CHECK (role = 'owner'),
  ordinal bigint GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (workspace,user_id)
);
CREATE INDEX by_user ON members(user_id,ordinal);
CREATE TABLE projects (
  id text PRIMARY KEY, workspace text NOT NULL REFERENCES workspaces(id),
  name text NOT NULL, example text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  draft json, ordinal bigint GENERATED ALWAYS AS IDENTITY,
  UNIQUE(workspace,id)
);
CREATE INDEX by_workspace ON projects(workspace,ordinal);

-- Preserve field order when reconstructing exact CLI scripts and hashes.
CREATE TABLE revisions (
  workspace text REFERENCES workspaces(id), id text, project text NOT NULL, draft json NOT NULL,
  PRIMARY KEY (workspace,id)
);
CREATE TABLE jobs (
  id text PRIMARY KEY, workspace text NOT NULL, project_id text NOT NULL,
  author text NOT NULL REFERENCES "user"(id), request text NOT NULL,
  revision text NOT NULL, target text NOT NULL CHECK (target IN ('managed','device')),
  device text, state text NOT NULL CHECK (state IN
    ('queued','preparing','recording','rendering','uploading','cancelling','cancelled','failed','interrupted','completed')),
  scene integer, created bigint NOT NULL, updated bigint NOT NULL,
  ordinal bigint GENERATED ALWAYS AS IDENTITY,
  runner text, lease text, expires bigint, seconds double precision, checksum text, media_id text,
  FOREIGN KEY (workspace,project_id) REFERENCES projects(workspace,id),
  FOREIGN KEY (workspace,revision) REFERENCES revisions(workspace,id),
  UNIQUE(workspace,author,request), UNIQUE(workspace,id),
  CHECK ((lease IS NULL) = (expires IS NULL)),
  CHECK ((state = 'completed') = (media_id IS NOT NULL))
);
CREATE INDEX pending ON jobs(target,ordinal) WHERE state='queued';
CREATE INDEX recent ON jobs(workspace,project_id,ordinal DESC);
CREATE INDEX leases ON jobs(expires) WHERE expires IS NOT NULL;
CREATE UNIQUE INDEX running ON jobs(runner) WHERE lease IS NOT NULL;

CREATE TABLE recording_files (
  id text PRIMARY KEY, workspace text NOT NULL, job text NOT NULL,
  backend text NOT NULL, movie_bytes integer NOT NULL, report_bytes integer NOT NULL, report_sha text NOT NULL,
  FOREIGN KEY (workspace,job) REFERENCES jobs(workspace,id),
  UNIQUE(workspace,job,id)
);
ALTER TABLE jobs ADD FOREIGN KEY (workspace,id,media_id) REFERENCES recording_files(workspace,job,id);
