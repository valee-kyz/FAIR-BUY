# Project memory

## Product intent & audience

- App with authentication: Sign In, Create Account, Admin sign-in flows.
- Customer-facing user dashboard with tabbed sections (e.g., Overview/Shop, Wallet).
- Wallet tab includes a token payment requests list and now also the Withdrawal / Claim section.
- Frontend in `frontend/` using React/TSX; backend code exists but is out of scope for current UI fixes.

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

- User constraint: do not touch components outside the Sign In / Create Account forms (earlier scope); later scope expanded to dashboard layout changes.
- Key technical finding: shared `.form-control` rule lives outside any cascade layer, so it overrides Tailwind padding utilities. Direct padding (inline styles) was needed to reliably reserve space for the left icon.
- File `frontend/.../AuthPage.tsx` uses Windows-style (CRLF) line endings; multi-line search/replace must be line-ending-aware.
- Fixed missing `KeyRound` icon import that would have broken the build.
- Withdrawal / Claim section (claim type, item picker, amount, claim button, submitted-claims list with statuses) moved unchanged from dashboard home/shop pages to the bottom of the Wallet tab. App builds cleanly after the move.

## Open questions & assumptions

- Assumption: "workspace" in the user's request refers to the Wallet tab in the customer dashboard. User was told to flag if they meant a different location.
- Pre-existing, unrelated build error in `SpecialAccountAdminSection.tsx`: it expects a `role` field on a member list type that doesn't define it. Left unfixed per scope; user may request a fix.
- Assumption: inline/direct padding is acceptable over restructuring into a `flex items-center gap-3` wrapper.