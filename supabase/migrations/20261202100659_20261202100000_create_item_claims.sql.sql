/*
# Completed-installment item claims

1. Plain-English summary
   When a member finishes paying an installment plan (status COMPLETED), they can now
   request to claim/collect the physical item. Each claim is one row here, so the full
   payment history stays intact in installment_plans / installment_remittances and the
   claim itself is separately traceable from request → admin approval → collected.

2. New Tables
   - `item_claims`
     - `id` (uuid, primary key)
     - `plan_id` (uuid, not null, unique — one claim per completed installment plan;
       references installment_plans, cascade on delete)
     - `user_id` (uuid, not null — the member who paid; references users, cascade)
     - `catalog_item_id` (uuid, not null — the item being claimed; references catalog_items)
     - `status` (text, not null, default 'CLAIM_REQUESTED'; check in
       'CLAIM_REQUESTED' | 'CLAIMED' | 'REJECTED')
     - `requested_at` (timestamptz, not null)
     - `reviewed_by_admin_id` (uuid, nullable — admin who decided)
     - `reviewed_at` (timestamptz, nullable)
     - `created_at` (timestamptz, not null, default now())

3. Modified Tables
   - None. Installment plans and their payment history are never deleted or hidden when
     a plan completes; the claim is a separate, additive record.

4. Security changes
   - RLS enabled; row-level security denies direct browser access (no policies for
     anon/authenticated), matching the lockdown of all other public tables. All access
     flows through the api edge function's service role.
   - Privileges revoked from anon/authenticated; service_role granted full access.

5. Notes
   - The unique constraint on plan_id gives natural idempotency: a member cannot submit
     two claims for the same completed installment.
   - Idempotent migration (IF NOT EXISTS); safe to re-run.
*/

CREATE TABLE IF NOT EXISTS item_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL UNIQUE REFERENCES installment_plans(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  catalog_item_id uuid NOT NULL REFERENCES catalog_items(id),
  status text NOT NULL DEFAULT 'CLAIM_REQUESTED'
    CHECK (status IN ('CLAIM_REQUESTED', 'CLAIMED', 'REJECTED')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by_admin_id uuid,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE item_claims ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE item_claims FROM anon;
REVOKE ALL PRIVILEGES ON TABLE item_claims FROM authenticated;

GRANT ALL PRIVILEGES ON TABLE item_claims TO service_role;
