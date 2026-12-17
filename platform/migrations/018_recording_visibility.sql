-- Old recordings, signed-in sessions, device recordings and exports default to private.
ALTER TABLE jobs ADD COLUMN requested_public boolean NOT NULL DEFAULT false,
  ADD COLUMN share_id uuid UNIQUE;
ALTER TABLE jobs ADD CONSTRAINT device_only_is_private CHECK (storage IS DISTINCT FROM 'local' OR share_id IS NULL);
-- A revoked link must never work again, including after recovery from Trash.
CREATE FUNCTION reset_recording_link() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.state IN ('trashed','deleted') THEN NEW.share_id := NULL; END IF;
  IF OLD.share_id IS DISTINCT FROM NEW.share_id THEN DELETE FROM previews WHERE job=OLD.id; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER reset_recording_link BEFORE UPDATE OF state,share_id ON jobs
  FOR EACH ROW EXECUTE FUNCTION reset_recording_link();
