/*
# Allow daily payment frequency

1. Modified Tables
- `plan_requests.frequency` — check constraint widened from ('WEEKLY','MONTHLY') to ('WEEKLY','MONTHLY','DAILY') so members can request daily installment plans.
- `installment_plans.frequency` — same widening, so approved daily plans can be stored.
2. Security
- No policy or grant changes; this is a constraint widening only.
3. Notes
- No column types, names, or data are touched: only the CHECK constraints are replaced. Existing WEEKLY and MONTHLY rows remain valid.
- The plan-request validation in the `api` edge function is updated in the same change to accept DAILY with 7, 14, 30, or 60 payments.
*/

ALTER TABLE plan_requests DROP CONSTRAINT IF EXISTS plan_requests_frequency_check;
ALTER TABLE plan_requests ADD CONSTRAINT plan_requests_frequency_check CHECK (frequency IN ('WEEKLY','MONTHLY','DAILY'));

ALTER TABLE installment_plans DROP CONSTRAINT IF EXISTS installment_plans_frequency_check;
ALTER TABLE installment_plans ADD CONSTRAINT installment_plans_frequency_check CHECK (frequency IN ('WEEKLY','MONTHLY','DAILY'));
