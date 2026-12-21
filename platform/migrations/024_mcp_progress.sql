-- Only bounded stage codes and counters. No page, selector or sign-in data.
ALTER TABLE mcp_requests
  ADD COLUMN phase text,
  ADD COLUMN issue text,
  ADD COLUMN step_index integer,
  ADD COLUMN step_total integer,
  ADD COLUMN sequence_no integer NOT NULL DEFAULT 0,
  ADD COLUMN observed bigint;
