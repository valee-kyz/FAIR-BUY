# Project memory

## Product intent & audience

- App with authentication: Sign In, Create Account, Admin sign-in flows.
- Customer-facing user dashboard with tabbed sections (e.g., Overview/Shop, Wallet).
- Wallet tab includes a token payment requests list and the Withdrawal / Claim section.
- Backend lives in `backend/` (server-rendered API, deployed on Render); frontend is a React/TSX SPA in `frontend/`, deployed on Netlify at `fair-buy.netlify.app`.
- Registration flow includes a terms agreement fetched from the backend (`/api/settings/terms`).
- Backend uses SQLite (via `backend/src/db/client.ts` with pragmas) with a schema of 15 tables defined in `backend/src/db/schema.ts`; seed data includes an admin account, three settings entries, and sample catalog items.

## Brand personality & voice

- Implementation-focused, precise, scope-respecting communication.

## Visual design & UX direction

- Auth forms use external field labels above each input box; no placeholder/example text inside inputs.
- Input boxes contain only a left-aligned icon (absolute positioned, `left-3.5 top-1/2 -translate-y-1/2 pointer-events-none`) plus typed text.
- Target icon/text spacing: `pl-11 pr-4` (or `pl-12`) so text starts cleanly right of the icon.
- Icons sourced from lucide-react (e.g., `KeyRound`).
- Tailwind CSS utilities for layout; a shared stylesheet also styles `.form-control`.
- Dashboard tab content is rendered as distinct sections within a single tab panel; withdrawal/claim placed at the bottom of the Wallet tab, after the payment requests list.

## Decisions, constraints & rationale

- Standing user rule: surgical edits only; never rewrite, refactor, delete, or alter existing routes, components, schemas, styles, or unrelated code.
- Shared `.form-control` rule lives outside any cascade layer, overriding Tailwind padding utilities; inline padding was needed to reliably reserve space for the left icon.
- `AuthPage.tsx` uses CRLF line endings; multi-line search/replace must be line-ending-aware.
- Withdrawal / Claim section moved unchanged from dashboard home/shop pages to the bottom of the Wallet tab; builds cleanly.
- Netlify deployment evolution:
  - Originally published built `dist` at repo root; later flipped to building inside `frontend`, which caused `Deploy directory 'frontend/dist' does not exist`.
  - Current fix: build `outDir` is `dist` inside the frontend folder, and `netlify.toml` sets base `frontend`, publish `dist` (relative → resolves to `frontend/dist`), SPA redirect (`/*` → `/index.html`, 200), and `/assets/*` caching.
  - Verified locally: building from inside `frontend` exits 0 and produces `dist/index.html`, `_redirects`, and bundled `/assets/` files; stray root-level dist removed (note: root builds recreate it).
- API/env architecture:
  - Frontend originally talked only to a hosted API (Supabase edge function) with no `VITE_API_URL` support. Added `VITE_API_URL` env handling: when set (e.g., Render URL), requests go to that server's `/api` routes; URL builder strips accidental double `/api` segments.
  - Customer Registration no longer blocks on terms failure — falls back to a clean default agreement in the confirmation dialog.
  - Backend `settings/terms` route hardened: missing row returns default terms with HTTP 200; DB query errors are logged server-side but the client still receives default terms (no 503/crash).
- Database resilience (backend):
  - `backend/src/db/client.ts` now creates all tables idempotently (`CREATE TABLE IF NOT EXISTS`, matching schema definitions including indexes/uniqueness) right after `sqlite` init and pragmas, so the schema always exists before any query — eliminates "table does not exist" crashes on fresh deployments.
  - `backend/src/db/seed.ts` refactored into a reusable function that inserts only missing records (admin, settings, catalog items); preserves existing data, safe to run at every startup, still works when run manually. No longer closes the shared DB when imported by the server.
  - Verified: backend `npm run build` exits 0; fresh DB test created all 15 tables + seed data, second run preserved admin without duplication.
- Workspace has no git connection; pushing commits to GitHub (`main`) is the user's manual step, followed by Redeploy on Render/Netlify.

## Open questions & assumptions

- Pre-existing, unrelated build error in `SpecialAccountAdminSection.tsx`: expects a `role` field missing from the member list type. Left unfixed per scope; user may request a fix.
- Assumption: inline/direct padding is acceptable over restructuring into a `flex items-center gap-3` wrapper.
- Deployment not yet confirmed: user must push to GitHub and redeploy. With the corrected relative publish path, no Netlify dashboard overrides should be needed. If frontend should talk to Render, `VITE_API_URL` must be set in Netlify env vars.
- Whether the Render backend is live/verified end-to-end is unknown; hosted API needed no changes.
- User's "editing requires a Chromium browser" request was clarified as them wanting direct edit access; they were offered guidance rather than action. A root-level `npm run build` also exited 0.