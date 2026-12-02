# Project memory

## Product intent & audience

- App with authentication: Sign In, Create Account, Admin sign-in flows.
- Customer-facing user dashboard with tabbed sections (e.g., Overview/Shop, Wallet).
- Wallet tab includes a token payment requests list and the Withdrawal / Claim section.
- Frontend in `frontend/` using React/TSX; backend code exists but is out of scope for current UI fixes.
- Intended to be deployed as a SPA on Netlify.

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
- Earlier scope was auth forms only; later expanded to dashboard layout changes.
- Shared `.form-control` rule lives outside any cascade layer, overriding Tailwind padding utilities; inline padding was needed to reliably reserve space for the left icon.
- `AuthPage.tsx` uses CRLF line endings; multi-line search/replace must be line-ending-aware.
- Withdrawal / Claim section moved unchanged from dashboard home/shop pages to the bottom of the Wallet tab; builds cleanly.
- Netlify SPA setup: build output is `dist` at the project root (not `frontend/dist`); a `_redirects` file in the frontend's public folder with `/* /index.html 200` is copied into `dist`. `/assets/*` files are served directly since the redirect only applies to unmatched paths. Netlify should publish `dist` with build command `npm run build`.
- Build verified exiting with code 0 after the Netlify change.

## Open questions & assumptions

- Pre-existing, unrelated build error in `SpecialAccountAdminSection.tsx`: expects a `role` field missing from the member list type. Left unfixed per scope; user may request a fix.
- Assumption: inline/direct padding is acceptable over restructuring into a `flex items-center gap-3` wrapper.
- Assumption: Netlify build command `npm run build` / publish dir `dist` as advised; user hasn't confirmed deployment yet.