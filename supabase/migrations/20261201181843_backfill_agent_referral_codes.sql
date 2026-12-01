/*
# Backfill 5-digit referral codes for agents

1. Purpose
   - Agents now receive auto-generated unique 5-digit referral codes (10000-99999) at signup.
   - Any AGENT row whose `agent_code` is NULL or empty gets a random free code.
2. Modified Tables
   - `users`: fills `agent_code` for AGENT rows only; no other columns touched.
3. Security
   - No RLS, policy, or grant changes.
4. Notes
   - Idempotent: re-running finds no further rows to update.
   - The existing unique constraint on `agent_code` protects against races.
*/
DO $$
DECLARE
  row record;
  candidate text;
BEGIN
  FOR row IN SELECT id FROM users WHERE role = 'AGENT' AND (agent_code IS NULL OR agent_code = '') LOOP
    LOOP
      candidate := (10000 + floor(random() * 90000))::int::text;
      EXIT WHEN NOT EXISTS (SELECT 1 FROM users WHERE agent_code = candidate);
    END LOOP;
    UPDATE users SET agent_code = candidate WHERE id = row.id;
  END LOOP;
END $$;
