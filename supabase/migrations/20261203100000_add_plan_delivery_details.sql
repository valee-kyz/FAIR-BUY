ALTER TABLE plan_requests
  ADD COLUMN IF NOT EXISTS delivery_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS delivery_phone text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS delivery_address text NOT NULL DEFAULT '';
