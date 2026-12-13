import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import * as schema from './schema.js'

const databaseUrl = process.env.DATABASE_URL ?? './gst.sqlite'
const databasePath = resolve(process.cwd(), databaseUrl)
mkdirSync(dirname(databasePath), { recursive: true })

export const sqlite = new Database(databasePath)
sqlite.pragma('foreign_keys = ON')
sqlite.pragma('journal_mode = WAL')

// Mirrors backend/src/db/schema.ts so a fresh database always has the full
// schema on startup, before any query runs. Safe to re-run: every statement
// is CREATE TABLE / CREATE INDEX IF NOT EXISTS.
sqlite.exec(`
CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  full_name text NOT NULL,
  email text NOT NULL,
  username text,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'USER',
  activation_status text NOT NULL DEFAULT 'UNPAID',
  token_balance integer NOT NULL DEFAULT 0,
  agent_code text,
  ac_code text,
  avatar_url text,
  commission_balance_ngn integer NOT NULL DEFAULT 0,
  special_account_unlocked integer NOT NULL DEFAULT 0,
  special_account_balance_ngn real NOT NULL DEFAULT 0,
  monthly_charge_due_at integer,
  created_at integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (email);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_unique ON users (username);
CREATE UNIQUE INDEX IF NOT EXISTS users_agent_code_unique ON users (agent_code);
CREATE INDEX IF NOT EXISTS users_activation_status_idx ON users (activation_status);

CREATE TABLE IF NOT EXISTS customer_profiles (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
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
  id text PRIMARY KEY,
  key text NOT NULL,
  content text NOT NULL,
  updated_at integer NOT NULL,
  updated_by_admin_id text REFERENCES users(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS app_settings_key_unique ON app_settings (key);

CREATE TABLE IF NOT EXISTS activation_payments (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_ngn integer NOT NULL DEFAULT 2000,
  sender_name text NOT NULL,
  payment_reference text NOT NULL,
  receipt_url text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  reviewed_by_admin_id text REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at integer,
  created_at integer NOT NULL
);
CREATE INDEX IF NOT EXISTS activation_payments_user_id_idx ON activation_payments (user_id);
CREATE INDEX IF NOT EXISTS activation_payments_status_idx ON activation_payments (status);

CREATE TABLE IF NOT EXISTS monthly_payments (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_ngn integer NOT NULL DEFAULT 2000,
  sender_name text NOT NULL,
  payment_reference text NOT NULL,
  receipt_url text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  reviewed_by_admin_id text REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at integer,
  created_at integer NOT NULL
);
CREATE INDEX IF NOT EXISTS monthly_payments_user_id_idx ON monthly_payments (user_id);
CREATE INDEX IF NOT EXISTS monthly_payments_status_idx ON monthly_payments (status);

CREATE TABLE IF NOT EXISTS catalog_items (
  id text PRIMARY KEY,
  category text NOT NULL,
  brand text NOT NULL,
  model text NOT NULL,
  inches_or_size text NOT NULL,
  condition text NOT NULL DEFAULT 'NEW',
  price_ngn integer NOT NULL,
  specs text NOT NULL,
  image_url text,
  in_stock integer NOT NULL DEFAULT 1,
  created_at integer NOT NULL
);
CREATE INDEX IF NOT EXISTS catalog_items_category_idx ON catalog_items (category);

CREATE TABLE IF NOT EXISTS token_transactions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tokens_purchased integer NOT NULL,
  amount_ngn integer NOT NULL,
  plan_name text NOT NULL,
  created_at integer NOT NULL
);
CREATE INDEX IF NOT EXISTS token_transactions_user_id_idx ON token_transactions (user_id);

CREATE TABLE IF NOT EXISTS token_payments (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tokens_purchased integer NOT NULL,
  amount_ngn integer NOT NULL,
  plan_name text NOT NULL,
  sender_name text NOT NULL,
  payment_reference text NOT NULL,
  receipt_url text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  reviewed_by_admin_id text REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at integer,
  created_at integer NOT NULL
);
CREATE INDEX IF NOT EXISTS token_payments_user_id_idx ON token_payments (user_id);
CREATE INDEX IF NOT EXISTS token_payments_status_idx ON token_payments (status);

CREATE TABLE IF NOT EXISTS plan_requests (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  catalog_item_id text NOT NULL REFERENCES catalog_items(id),
  frequency text NOT NULL,
  total_price_ngn integer NOT NULL,
  total_periods integer NOT NULL,
  amount_per_period_ngn integer NOT NULL,
  sender_name text NOT NULL,
  payment_reference text NOT NULL,
  delivery_name text NOT NULL DEFAULT '',
  delivery_phone text NOT NULL DEFAULT '',
  delivery_address text NOT NULL DEFAULT '',
  receipt_url text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  reviewed_by_admin_id text REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at integer,
  created_at integer NOT NULL
);
CREATE INDEX IF NOT EXISTS plan_requests_user_id_idx ON plan_requests (user_id);
CREATE INDEX IF NOT EXISTS plan_requests_status_idx ON plan_requests (status);

CREATE TABLE IF NOT EXISTS installment_plans (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  catalog_item_id text NOT NULL REFERENCES catalog_items(id),
  frequency text NOT NULL,
  total_price_ngn integer NOT NULL,
  total_periods integer NOT NULL,
  amount_per_period_ngn real NOT NULL,
  periods_paid integer NOT NULL DEFAULT 0,
  amount_remitted_ngn integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'ACTIVE',
  created_at integer NOT NULL
);
CREATE INDEX IF NOT EXISTS installment_plans_user_id_idx ON installment_plans (user_id);

CREATE TABLE IF NOT EXISTS installment_remittances (
  id text PRIMARY KEY,
  installment_plan_id text NOT NULL REFERENCES installment_plans(id) ON DELETE CASCADE,
  amount_ngn integer NOT NULL,
  receipt_url text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  created_at integer NOT NULL
);
CREATE INDEX IF NOT EXISTS installment_remittances_plan_id_idx ON installment_remittances (installment_plan_id);
CREATE INDEX IF NOT EXISTS installment_remittances_status_idx ON installment_remittances (status);

CREATE TABLE IF NOT EXISTS special_account_pins (
  id text PRIMARY KEY,
  pin text NOT NULL,
  assigned_user_id text REFERENCES users(id) ON DELETE SET NULL,
  redeemed_by_user_id text REFERENCES users(id) ON DELETE SET NULL,
  redeemed_at integer,
  revoked_at integer,
  created_at integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS special_account_pins_pin_unique ON special_account_pins (pin);
CREATE INDEX IF NOT EXISTS special_account_pins_assigned_user_idx ON special_account_pins (assigned_user_id);

CREATE TABLE IF NOT EXISTS special_account_transactions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  installment_remittance_id text NOT NULL REFERENCES installment_remittances(id) ON DELETE CASCADE,
  amount_ngn real NOT NULL,
  created_at integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS special_account_transactions_remittance_unique ON special_account_transactions (installment_remittance_id);
CREATE INDEX IF NOT EXISTS special_account_transactions_user_id_idx ON special_account_transactions (user_id);

CREATE TABLE IF NOT EXISTS agent_commissions (
  id text PRIMARY KEY,
  agent_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  installment_remittance_id text NOT NULL REFERENCES installment_remittances(id) ON DELETE CASCADE,
  amount_ngn integer NOT NULL,
  created_at integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS agent_commissions_remittance_unique ON agent_commissions (installment_remittance_id);
CREATE INDEX IF NOT EXISTS agent_commissions_agent_id_idx ON agent_commissions (agent_id);

CREATE TABLE IF NOT EXISTS withdrawal_requests (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL,
  amount_ngn integer NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  reviewed_by_admin_id text REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at integer,
  created_at integer NOT NULL
);
CREATE INDEX IF NOT EXISTS withdrawal_requests_user_id_idx ON withdrawal_requests (user_id);
CREATE INDEX IF NOT EXISTS withdrawal_requests_status_idx ON withdrawal_requests (status);
`)

const userColumns = sqlite.prepare('PRAGMA table_info(users)').all() as { name: string }[]
if (!userColumns.some((column) => column.name === 'ac_code')) {
  sqlite.exec('ALTER TABLE users ADD COLUMN ac_code text')
}
if (!userColumns.some((column) => column.name === 'avatar_url')) {
  sqlite.exec('ALTER TABLE users ADD COLUMN avatar_url text')
}
sqlite.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_ac_code_unique ON users (ac_code)')

const usersWithoutAcCode = sqlite.prepare(
  'SELECT id FROM users WHERE ac_code IS NULL OR ac_code = \'\'',
).all() as { id: string }[]
for (const user of usersWithoutAcCode) {
  let acCode = ''
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const candidate = `AC-${randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`
    const existing = sqlite.prepare('SELECT 1 FROM users WHERE ac_code = ?').get(candidate)
    if (!existing) {
      acCode = candidate
      break
    }
  }
  if (acCode) {
    sqlite.prepare('UPDATE users SET ac_code = ? WHERE id = ?').run(acCode, user.id)
  }
}

const planRequestColumns = new Set(
  (sqlite.prepare('PRAGMA table_info(plan_requests)').all() as { name: string }[])
    .map(({ name }) => name),
)
for (const [column, definition] of [
  ['delivery_name', "text NOT NULL DEFAULT ''"],
  ['delivery_phone', "text NOT NULL DEFAULT ''"],
  ['delivery_address', "text NOT NULL DEFAULT ''"],
] as const) {
  if (!planRequestColumns.has(column)) {
    sqlite.exec(`ALTER TABLE plan_requests ADD COLUMN ${column} ${definition}`)
  }
}

export const db = drizzle(sqlite, { schema })
