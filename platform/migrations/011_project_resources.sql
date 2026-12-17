-- The first origin owns these resource permissions. Excluded from
-- portable drafts, revisions and copied projects.
ALTER TABLE projects ADD COLUMN resource_origins text[],
  ADD CHECK (resource_origins IS NULL OR
    (draft IS NOT NULL AND cardinality(resource_origins) BETWEEN 2 AND 16));
