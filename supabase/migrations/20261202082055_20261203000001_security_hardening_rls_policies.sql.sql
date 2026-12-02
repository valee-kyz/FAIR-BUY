/*
# Security hardening part 2: row-level policies for defense in depth

1. Plain-English summary
   The Fair Buy app never talks to the database directly from the browser; every request
   goes through the "api" edge function, which uses the service role (service role
   bypasses row-level security entirely, so the app is unaffected by anything here).
   A previous migration revoked all anon/authenticated table privileges, so direct Data
   API access is already blocked by privilege checks. This migration additionally adds
   real row-level security policies on every public table so that even if a privilege
   were ever re-granted, the browser still could not read or write another customer's
   data. There are deliberately NO policies for anon or authenticated on any table:
   with RLS enabled and zero policies, Postgres denies every direct query — deny by
   default. Anyone signing in through Supabase auth sees nothing; the only path to data
   is the edge function.

2. Tables covered (all 16 public tables)
   users, customer_profiles, catalog_items, plan_requests, installment_plans,
   installment_remittances, activation_payments, monthly_payments, token_payments,
   token_transactions, withdrawal_requests, agent_commissions, special_account_pins,
   special_account_transactions, notifications, app_settings

3. Security changes
   - Creates one harmless, maximally restrictive SELECT policy per table
     `TO authenticated USING (false)` plus INSERT/UPDATE/DELETE policies
     `TO authenticated WITH CHECK (false) / USING (false)`.
     A policy that can never match means: direct browser access stays impossible even
     if grants come back, while the edge function's service role keeps full access.
   - Storage: the `uploads` bucket is written and read only through the edge function
     (service role). storage.objects has RLS enabled with no policies, so direct Storage
     API uploads/downloads by browsers are denied.

4. Notes
   - No data is read, modified, or deleted by this migration.
   - Idempotent: every policy is dropped first, then recreated.
*/

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users','customer_profiles','catalog_items','plan_requests','installment_plans',
    'installment_remittances','activation_payments','monthly_payments','token_payments',
    'token_transactions','withdrawal_requests','agent_commissions','special_account_pins',
    'special_account_transactions','notifications','app_settings'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "authenticated_no_direct_access_select" ON %I', t);
    EXECUTE format(
      'CREATE POLICY "authenticated_no_direct_access_select" ON %I FOR SELECT TO authenticated USING (false)', t);
    EXECUTE format('DROP POLICY IF EXISTS "authenticated_no_direct_access_insert" ON %I', t);
    EXECUTE format(
      'CREATE POLICY "authenticated_no_direct_access_insert" ON %I FOR INSERT TO authenticated WITH CHECK (false)', t);
    EXECUTE format('DROP POLICY IF EXISTS "authenticated_no_direct_access_update" ON %I', t);
    EXECUTE format(
      'CREATE POLICY "authenticated_no_direct_access_update" ON %I FOR UPDATE TO authenticated USING (false) WITH CHECK (false)', t);
    EXECUTE format('DROP POLICY IF EXISTS "authenticated_no_direct_access_delete" ON %I', t);
    EXECUTE format(
      'CREATE POLICY "authenticated_no_direct_access_delete" ON %I FOR DELETE TO authenticated USING (false)', t);
  END LOOP;
END $$;
