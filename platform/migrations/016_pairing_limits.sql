CREATE TABLE pairing_limits (
  bucket text PRIMARY KEY,
  until_ms bigint NOT NULL,
  attempts integer NOT NULL CHECK (attempts>0)
);
CREATE INDEX pairing_limit_expiry ON pairing_limits(until_ms);
