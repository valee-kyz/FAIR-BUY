# Project memory

## Product intent & audience

- App with authentication: Sign In, Create Account, Admin sign-in flows.
- Customer-facing user dashboard with tabbed sections (e.g., Overview/Shop, Wallet).
- Wallet tab includes a token payment requests list and the Withdrawal / Claim section.
- Frontend in `frontend/` using React/TSX; backend code exists but is out of scope for current UI fixes.
- Deployed as a SPA on Netlify at `fair-buy.netlify.app`.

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
  - Next attempt set publish to `frontend/dist` while base was `frontend` — Netlify resolves publish relative to base, producing `frontend/frontend/dist` and failing again.
  - Current fix: build `outDir` is `dist` inside the frontend folder, and `netlify.toml` sets base `frontend`, publish `dist` (relative → resolves to `frontend/dist`), SPA redirect (`/*` → `/index.html`, 200), and `/assets/*` caching.
  - Verified locally: building from inside `frontend` exits 0 and produces `dist/index.html`, `_redirects`, and bundled `/assets/` files; stray root-level dist removed.
- Workspace has no git connection; pushing commits to GitHub is the user's manual step.

## Open questions & assumptions

- Pre-existing, unrelated build error in `SpecialAccountAdminSection.tsx`: expects a `role` field missing from the member list type. Left unfixed per scope; user may request a fix.
- Assumption: inline/direct padding is acceptable over restructuring into a `flex items-center gap-3` wrapper.
- Deployment not yet confirmed: user must push to GitHub and redeploy. With the corrected relative publish path, no Netlify dashboard overrides should be needed — the config file owns base/build/publish. If it fails again, verify no dashboard base-directory override is set.