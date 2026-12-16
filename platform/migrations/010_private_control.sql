-- Only a fresh tab's public key is saved. Private frames and actions never
-- enter PostgreSQL, even while the author is signing in.
ALTER TABLE jobs ADD COLUMN controller text,
  ADD CHECK (controller IS NULL OR (live IS NOT NULL AND controller ~ '^B[A-Za-z0-9+/]{86}=$'));
