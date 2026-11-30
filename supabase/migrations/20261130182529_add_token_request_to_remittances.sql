/*
# Token requests on installment remittances

1. Modified Tables
- `installment_remittances`
  - `token_requested` (boolean, not null, default false): set when a member ticks
    "Request Token with this Payment" while submitting an installment payment receipt.
  - `issued_token` (integer, null): the number of tokens the admin issued when the
    receipt was confirmed. Null until confirmation.

2. Security
- No policy changes: the table already has RLS enabled and is only reached through
  the service-role edge function. New columns inherit the existing table grants.

3. Notes
- On confirmation, the admin flow reads `token_requested`, credits the tokens into
  `token_transactions` and the user's `token_balance`, stamps `issued_token`, and
  inserts a row into `notifications` so the member sees the approval in the bell.
- Idempotent: guarded with IF NOT EXISTS via information_schema check.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'installment_remittances' AND column_name = 'token_requested'
  ) THEN
    ALTER TABLE installment_remittances
      ADD COLUMN token_requested boolean NOT NULL DEFAULT false;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'installment_remittances' AND column_name = 'issued_token'
  ) THEN
    ALTER TABLE installment_remittances
      ADD COLUMN issued_token integer;
  END IF;
END $$;