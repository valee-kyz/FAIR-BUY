/*
# Enable Special Account withdrawals

1. Modified tables
- `withdrawal_requests`: the `type` check now also allows 'SPECIAL_ACCOUNT', so users can
  request a withdrawal against the shared Special Account balance.
- `special_account_transactions`: new `type` column ('CREDIT' by default, or 'WITHDRAWAL').
  `installment_remittance_id` is now nullable so a withdrawal row can reference no repayment.

2. Important notes
- Existing rows keep their meaning: they default to 'CREDIT'.
- The shared balance is the SUM of all transaction amounts, so an approved withdrawal is
  recorded as one negative 'WITHDRAWAL' row.
- No RLS or grant changes: the edge function uses the service role.
*/

ALTER TABLE withdrawal_requests DROP CONSTRAINT IF EXISTS withdrawal_requests_type_check;
ALTER TABLE withdrawal_requests ADD CONSTRAINT withdrawal_requests_type_check
  CHECK (type IN ('ITEM','CASH','SPECIAL_ACCOUNT'));

ALTER TABLE special_account_transactions ALTER COLUMN installment_remittance_id DROP NOT NULL;

ALTER TABLE special_account_transactions
  ADD COLUMN IF NOT EXISTS type text NOT NULL DEFAULT 'CREDIT';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'special_account_transactions_type_check') THEN
    ALTER TABLE special_account_transactions ADD CONSTRAINT special_account_transactions_type_check
      CHECK (type IN ('CREDIT','WITHDRAWAL'));
  END IF;
END $$;
