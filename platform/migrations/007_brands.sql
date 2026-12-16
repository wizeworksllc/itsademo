-- Removing a shelf entry keeps immutable snapshots used by projects and exports.
CREATE TABLE brand_kits (
  workspace text REFERENCES workspaces(id),
  id text CHECK (id ~ '^[0-9a-f]{64}$'),
  name text NOT NULL, accent text NOT NULL,
  backend text NOT NULL, bytes integer NOT NULL CHECK (bytes BETWEEN 1 AND 9000000),
  listed boolean NOT NULL DEFAULT false,
  ordinal bigint GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (workspace,id)
);
ALTER TABLE workspaces ADD COLUMN brand_version integer NOT NULL DEFAULT 0;
-- Keep the sample reconstructible when the preview origin changes.
ALTER TABLE projects ADD COLUMN presentation json CHECK (draft IS NULL OR presentation IS NULL);
