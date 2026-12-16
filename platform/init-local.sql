-- First boot of the local Compose volume only.
DO $$
BEGIN
  EXECUTE format('CREATE ROLE itsademo LOGIN PASSWORD %L',
    trim(pg_read_file('/run/secrets/postgres_app')));
END $$;
ALTER DATABASE itsademo OWNER TO itsademo;
