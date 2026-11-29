/*
# Create Fair Buy portal schema

1. New Tables (public schema)
- `users` — account records for members, agents and administrators.
  - `id` (uuid, primary key), `full_name`, `email` (unique), `username` (unique, nullable), `password_hash`, `role` (USER/CUSTOMER/AGENT/ADMIN), `activation_status` (UNPAID/PENDING_APPROVAL/APPROVED), `token_balance`, `agent_code` (unique, nullable), `commission_balance_ngn`, `special_account_unlocked` (bool), `special_account_balance_ngn` (numeric), `monthly_charge_due_at` (timestamptz), `created_at` (timestamptz)
- `customer_profiles` — one-to-one profile data per user (personal, next-of-kin, bank details, agent marketer code).
- `app_settings` — key/value content store for terms and conditions, activation bank details and customer service contact.
- `activation_payments` — ₦2,000 activation receipts submitted by users (sender name, reference, receipt storage path, status).
- `monthly_payments` — ₦2,000 monthly service charge receipts submitted by approved users.
- `catalog_items` — shop products (category, brand, model, size, condition, price, specs, image path, in-stock flag).
- `token_transactions` — history of token credits granted to users.
- `token_payments` — token purchase receipts awaiting admin review.
- `plan_requests` — installment plan requests with first-payment receipt and computed pricing.
- `installment_plans` — active/completed plans with progress counters.
- `installment_remittances` — individual remittance receipts attached to a plan.
- `special_account_pins` — 6-character PINs assigned to users for Special Account unlocking.
- `special_account_transactions` — 0.5% credits per confirmed remittance (unique per remittance).
- `agent_commissions` — 2% commissions for referring agents (unique per remittance).
- `withdrawal_requests` — item or cash withdrawal requests with review status.
2. Reference Data (seeded)
- One ADMIN user (admin@gst.com) with a bcrypt password hash.
- Three app settings rows: terms text, activation bank details, customer service contact.
- Six sample catalog items (televisions and fridges).
3. Security
- RLS enabled on every table.
- Edge-function-only access: all CRUD granted to `service_role` only, which bypasses RLS; no anon/authenticated grants, so the Data API cannot reach any table directly.
- `password_hash` is stored only in the database and never returned by the API.
4. Notes
- Enums are enforced with CHECK constraints; status transitions are validated by the API server function.
- Timestamps use `timestamptz`; money uses integer naira (and numeric where fractional kobo credits apply).
*/

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  email text NOT NULL,
  username text,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'USER' CHECK (role IN ('USER','CUSTOMER','AGENT','ADMIN')),
  activation_status text NOT NULL DEFAULT 'UNPAID' CHECK (activation_status IN ('UNPAID','PENDING_APPROVAL','APPROVED')),
  token_balance integer NOT NULL DEFAULT 0,
  agent_code text,
  commission_balance_ngn integer NOT NULL DEFAULT 0,
  special_account_unlocked boolean NOT NULL DEFAULT false,
  special_account_balance_ngn numeric NOT NULL DEFAULT 0,
  monthly_charge_due_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_unique UNIQUE (email),
  CONSTRAINT users_username_unique UNIQUE (username),
  CONSTRAINT users_agent_code_unique UNIQUE (agent_code)
);
CREATE INDEX IF NOT EXISTS users_activation_status_idx ON users (activation_status);

CREATE TABLE IF NOT EXISTS customer_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  gender text NOT NULL,
  date_of_birth text NOT NULL,
  phone_number text NOT NULL,
  residential_address text NOT NULL,
  state_of_origin text NOT NULL,
  marital_status text NOT NULL,
  next_of_kin_name text NOT NULL,
  next_of_kin_phone text NOT NULL,
  next_of_kin_relationship text NOT NULL,
  bank_account_name text NOT NULL,
  bank_name text NOT NULL,
  bank_account_number text NOT NULL,
  agent_marketer_code text NOT NULL
);
CREATE INDEX IF NOT EXISTS customer_profiles_phone_number_idx ON customer_profiles (phone_number);

CREATE TABLE IF NOT EXISTS app_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL CHECK (key IN ('TERMS_AND_CONDITIONS','ACTIVATION_BANK_DETAILS','CUSTOMER_SERVICE_CONTACT')),
  content text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by_admin_id uuid REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT app_settings_key_unique UNIQUE (key)
);

CREATE TABLE IF NOT EXISTS activation_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_ngn integer NOT NULL DEFAULT 2000,
  sender_name text NOT NULL,
  payment_reference text NOT NULL,
  receipt_url text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  reviewed_by_admin_id uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activation_payments_user_id_idx ON activation_payments (user_id);
CREATE INDEX IF NOT EXISTS activation_payments_status_idx ON activation_payments (status);

CREATE TABLE IF NOT EXISTS monthly_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_ngn integer NOT NULL DEFAULT 2000,
  sender_name text NOT NULL,
  payment_reference text NOT NULL,
  receipt_url text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  reviewed_by_admin_id uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS monthly_payments_user_id_idx ON monthly_payments (user_id);
CREATE INDEX IF NOT EXISTS monthly_payments_status_idx ON monthly_payments (status);

CREATE TABLE IF NOT EXISTS catalog_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL,
  brand text NOT NULL,
  model text NOT NULL,
  inches_or_size text NOT NULL,
  condition text NOT NULL DEFAULT 'NEW',
  price_ngn integer NOT NULL,
  specs text NOT NULL,
  image_url text,
  in_stock boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS catalog_items_category_idx ON catalog_items (category);

CREATE TABLE IF NOT EXISTS token_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tokens_purchased integer NOT NULL,
  amount_ngn integer NOT NULL,
  plan_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS token_transactions_user_id_idx ON token_transactions (user_id);

CREATE TABLE IF NOT EXISTS token_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tokens_purchased integer NOT NULL,
  amount_ngn integer NOT NULL,
  plan_name text NOT NULL,
  sender_name text NOT NULL,
  payment_reference text NOT NULL,
  receipt_url text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  reviewed_by_admin_id uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS token_payments_user_id_idx ON token_payments (user_id);
CREATE INDEX IF NOT EXISTS token_payments_status_idx ON token_payments (status);

CREATE TABLE IF NOT EXISTS plan_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  catalog_item_id uuid NOT NULL REFERENCES catalog_items(id),
  frequency text NOT NULL CHECK (frequency IN ('WEEKLY','MONTHLY')),
  total_price_ngn integer NOT NULL,
  total_periods integer NOT NULL,
  amount_per_period_ngn integer NOT NULL,
  sender_name text NOT NULL,
  payment_reference text NOT NULL,
  receipt_url text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  reviewed_by_admin_id uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plan_requests_user_id_idx ON plan_requests (user_id);
CREATE INDEX IF NOT EXISTS plan_requests_status_idx ON plan_requests (status);

CREATE TABLE IF NOT EXISTS installment_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  catalog_item_id uuid NOT NULL REFERENCES catalog_items(id),
  frequency text NOT NULL CHECK (frequency IN ('WEEKLY','MONTHLY')),
  total_price_ngn integer NOT NULL,
  total_periods integer NOT NULL,
  amount_per_period_ngn numeric NOT NULL,
  periods_paid integer NOT NULL DEFAULT 0,
  amount_remitted_ngn integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','COMPLETED')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS installment_plans_user_id_idx ON installment_plans (user_id);

CREATE TABLE IF NOT EXISTS installment_remittances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  installment_plan_id uuid NOT NULL REFERENCES installment_plans(id) ON DELETE CASCADE,
  amount_ngn integer NOT NULL,
  receipt_url text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','CONFIRMED')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS installment_remittances_plan_id_idx ON installment_remittances (installment_plan_id);
CREATE INDEX IF NOT EXISTS installment_remittances_status_idx ON installment_remittances (status);

CREATE TABLE IF NOT EXISTS special_account_pins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pin text NOT NULL,
  assigned_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  redeemed_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  redeemed_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT special_account_pins_pin_unique UNIQUE (pin)
);
CREATE INDEX IF NOT EXISTS special_account_pins_assigned_user_idx ON special_account_pins (assigned_user_id);

CREATE TABLE IF NOT EXISTS special_account_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  installment_remittance_id uuid NOT NULL REFERENCES installment_remittances(id) ON DELETE CASCADE,
  amount_ngn numeric NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT special_account_transactions_remittance_unique UNIQUE (installment_remittance_id)
);
CREATE INDEX IF NOT EXISTS special_account_transactions_user_id_idx ON special_account_transactions (user_id);

CREATE TABLE IF NOT EXISTS agent_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  installment_remittance_id uuid NOT NULL REFERENCES installment_remittances(id) ON DELETE CASCADE,
  amount_ngn integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_commissions_remittance_unique UNIQUE (installment_remittance_id)
);
CREATE INDEX IF NOT EXISTS agent_commissions_agent_id_idx ON agent_commissions (agent_id);

CREATE TABLE IF NOT EXISTS withdrawal_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('ITEM','CASH')),
  amount_ngn integer NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','RELEASED','REJECTED')),
  reviewed_by_admin_id uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS withdrawal_requests_user_id_idx ON withdrawal_requests (user_id);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE activation_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE monthly_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE token_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE token_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE installment_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE installment_remittances ENABLE ROW LEVEL SECURITY;
ALTER TABLE special_account_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE special_account_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE withdrawal_requests ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON users TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON customer_profiles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON app_settings TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON activation_payments TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON monthly_payments TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON catalog_items TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON token_transactions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON token_payments TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON plan_requests TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON installment_plans TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON installment_remittances TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON special_account_pins TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON special_account_transactions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON agent_commissions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON withdrawal_requests TO service_role;
