-- The original pairing only lets a computer receive jobs. Sending a
-- request and listing browser and scenario names require a new opt-in.
ALTER TABLE device_links ADD COLUMN dispatch boolean NOT NULL DEFAULT false;
