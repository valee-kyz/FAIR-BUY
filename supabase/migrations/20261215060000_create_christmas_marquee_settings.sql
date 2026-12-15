CREATE TABLE IF NOT EXISTS app_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL,
  content text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by_admin_id uuid REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT app_settings_key_unique UNIQUE (key)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ADMIN') THEN
    CREATE ROLE "ADMIN" NOLOGIN;
  END IF;
END $$;

GRANT "ADMIN" TO authenticator;

ALTER TABLE app_settings DROP CONSTRAINT IF EXISTS app_settings_key_check;
ALTER TABLE app_settings
  ADD CONSTRAINT app_settings_key_check CHECK (
    key IN (
      'TERMS_AND_CONDITIONS',
      'ACTIVATION_BANK_DETAILS',
      'CUSTOMER_SERVICE_CONTACT',
      'CHRISTMAS_MARQUEE_CONFIG'
    )
  );

ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_no_direct_access_select" ON app_settings;
DROP POLICY IF EXISTS "authenticated_no_direct_access_insert" ON app_settings;
DROP POLICY IF EXISTS "authenticated_no_direct_access_update" ON app_settings;
DROP POLICY IF EXISTS "authenticated_no_direct_access_delete" ON app_settings;
DROP POLICY IF EXISTS "christmas_marquee_public_read" ON app_settings;
DROP POLICY IF EXISTS "christmas_marquee_admin_insert" ON app_settings;
DROP POLICY IF EXISTS "christmas_marquee_admin_update" ON app_settings;

CREATE POLICY "christmas_marquee_public_read"
  ON app_settings
  FOR SELECT
  TO anon, authenticated, "ADMIN"
  USING (key = 'CHRISTMAS_MARQUEE_CONFIG');

CREATE POLICY "christmas_marquee_admin_insert"
  ON app_settings
  FOR INSERT
  TO authenticated, "ADMIN"
  WITH CHECK (
    key = 'CHRISTMAS_MARQUEE_CONFIG'
    AND EXISTS (
      SELECT 1
      FROM users
      WHERE users.id = auth.uid()
        AND users.role = 'ADMIN'
    )
  );

CREATE POLICY "christmas_marquee_admin_update"
  ON app_settings
  FOR UPDATE
  TO authenticated, "ADMIN"
  USING (
    key = 'CHRISTMAS_MARQUEE_CONFIG'
    AND EXISTS (
      SELECT 1
      FROM users
      WHERE users.id = auth.uid()
        AND users.role = 'ADMIN'
    )
  )
  WITH CHECK (
    key = 'CHRISTMAS_MARQUEE_CONFIG'
    AND EXISTS (
      SELECT 1
      FROM users
      WHERE users.id = auth.uid()
        AND users.role = 'ADMIN'
    )
  );

GRANT USAGE ON SCHEMA public TO anon, authenticated, "ADMIN";
GRANT SELECT ON app_settings TO anon, authenticated, "ADMIN";
GRANT INSERT, UPDATE ON app_settings TO authenticated, "ADMIN";

INSERT INTO app_settings (key, content)
VALUES (
  'CHRISTMAS_MARQUEE_CONFIG',
  '{"enabled":true,"message":"Season Greetings — I wish you a Merry Christmas and a Happy New Year!"}'
)
ON CONFLICT (key) DO NOTHING;
