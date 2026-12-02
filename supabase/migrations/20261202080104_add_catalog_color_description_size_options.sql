/*
# Add color, description, and selectable size options to catalog items

1. Plain-English summary
Admins need richer product details on the customer catalog: a color/variant field,
a full description, and a list of selectable options (TV inches, mattress sizes,
appliance capacities) customers can choose before starting a plan. This migration
adds three nullable text columns to the existing `catalog_items` table. Existing
rows are untouched (all new columns are nullable, so nothing is lost).

2. Modified tables
- `catalog_items`
  - `color` (text, nullable) — the color/variant of the product, e.g. "Black".
  - `description` (text, nullable) — the full marketing description shown to customers.
  - `size_options` (text, nullable) — comma-separated selectable options, e.g. "6x6,6x4.5,4.5x6" or "32,43,55".

3. Security
- No change to RLS, policies, or grants. The columns inherit the table's existing
  policy and grant setup (the Data API reads catalog_items through the edge
  function with the service role, which already bypasses/has the needed grants).
- The anon/authenticated SELECT grant already covers the whole table, so no new
  GRANT is required for the service-role edge function reads either.

4. Important notes
- No destructive operations; purely additive columns.
- `size_options` is parsed client-side by splitting on commas; empty string means
  "no selectable options" (single-size product).
*/

ALTER TABLE catalog_items
  ADD COLUMN IF NOT EXISTS color text,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS size_options text;

GRANT SELECT ON catalog_items TO service_role;
