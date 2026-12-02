/*
# Security hardening: lock down direct Data API access + atomic balance helpers

1. Plain-English summary
   The Fair Buy app never talks to the database directly from the browser; every request
   goes through the "api" edge function, which uses the service role. Previously, every
   public table carried blanket SELECT/INSERT/UPDATE/DELETE grants for the anon and
   authenticated roles (left over from initial provisioning). Row Level Security is
   enabled on every table with no policies, so those grants were already inert — but this
   migration formally removes them so that even a future policy mistake cannot expose
   data through the Data API. It also adds three small helper functions the edge function
   now uses to change balances atomically (check and update in one step), which prevents
   double-approval credit races and negative commission balances.

2. Tables affected (all 16 public tables; no data modified)
   users, customer_profiles, catalog_items, plan_requests, installment_plans,
   installment_remittances, activation_payments, monthly_payments, token_payments,
   token_transactions, withdrawal_requests, agent_commissions, special_account_pins,
   special_account_transactions, notifications, app_settings

3. New functions (service role only)
   - credit_token_balance(p_user_id, p_tokens): adds tokens to a user's balance atomically.
   - credit_commission_balance(p_user_id, p_amount): adds agent commission atomically.
   - deduct_commission_balance(p_user_id, p_amount): subtracts commission ONLY if the
     balance covers the amount, so balances can never go negative. Returns true when the
     deduction happened.
   All three are revoked from anon/authenticated/public and granted only to service_role.

4. Security changes
   - REVOKE ALL PRIVILEGES on every public table from `anon` and `authenticated`.
   - The service role keeps full access, so the edge function (the app's only database
     path) continues to work unchanged.

5. Notes
   - Storage: the `uploads` bucket is only written and read through the edge function
     (service role). Direct Storage API access is already denied because storage.objects
     has RLS enabled with no policies.
   - Safe to re-run (REVOKE / CREATE OR REPLACE are idempotent).
*/

REVOKE ALL PRIVILEGES ON TABLE
  users, customer_profiles, catalog_items, plan_requests, installment_plans,
  installment_remittances, activation_payments, monthly_payments, token_payments,
  token_transactions, withdrawal_requests, agent_commissions, special_account_pins,
  special_account_transactions, notifications, app_settings
FROM anon;

REVOKE ALL PRIVILEGES ON TABLE
  users, customer_profiles, catalog_items, plan_requests, installment_plans,
  installment_remittances, activation_payments, monthly_payments, token_payments,
  token_transactions, withdrawal_requests, agent_commissions, special_account_pins,
  special_account_transactions, notifications, app_settings
FROM authenticated;

-- Atomic balance helpers used by the api edge function (service role only).
CREATE OR REPLACE FUNCTION credit_token_balance(p_user_id uuid, p_tokens integer)
RETURNS void
LANGUAGE sql
SECURITY DEFINER SET search_path = public
AS $$
  UPDATE users SET token_balance = token_balance + p_tokens WHERE id = p_user_id;
$$;

CREATE OR REPLACE FUNCTION credit_commission_balance(p_user_id uuid, p_amount integer)
RETURNS void
LANGUAGE sql
SECURITY DEFINER SET search_path = public
AS $$
  UPDATE users SET commission_balance_ngn = commission_balance_ngn + p_amount WHERE id = p_user_id;
$$;

CREATE OR REPLACE FUNCTION deduct_commission_balance(p_user_id uuid, p_amount integer)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER SET search_path = public
AS $$
  UPDATE users
  SET commission_balance_ngn = commission_balance_ngn - p_amount
  WHERE id = p_user_id AND commission_balance_ngn >= p_amount
  RETURNING true;
$$;

REVOKE EXECUTE ON FUNCTION credit_token_balance(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION credit_commission_balance(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION deduct_commission_balance(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION credit_token_balance(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION credit_commission_balance(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION deduct_commission_balance(uuid, integer) TO service_role;
