/*
# Link item withdrawals to catalog products

1. New columns
- `withdrawal_requests.catalog_item_id` (uuid, nullable): stores the selected catalog product for item withdrawals. Cash withdrawals remain null.

2. Modified tables
- `withdrawal_requests`: adds a foreign-key reference to `catalog_items.id` without changing or removing existing withdrawal records.

3. Security
- No new client-facing table or policy is introduced. The existing edge function continues to use its server-side database client and enforces the authenticated user's ownership and administrator review rules.

4. Important notes
- Existing withdrawal requests are preserved and keep a null item link.
- The link uses `ON DELETE SET NULL` so removing a catalog product cannot delete or invalidate a withdrawal request.
*/

ALTER TABLE withdrawal_requests
  ADD COLUMN IF NOT EXISTS catalog_item_id uuid REFERENCES catalog_items(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS withdrawal_requests_catalog_item_id_idx
  ON withdrawal_requests(catalog_item_id);