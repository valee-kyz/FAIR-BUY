# Fair Buy

Fair Buy is a React dashboard and a separate Express API. The frontend lives in
`frontend/`; the TypeScript API, Drizzle schema, SQLite database, and receipt
storage live in `backend/`.

## Run locally

Install dependencies in both app folders, prepare the environment, apply the
SQLite schema, and seed the initial settings:

**Backend**

```powershell
if (-not (Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
```

Set `JWT_SECRET` in `backend\.env` to a long, random value, then run:

```powershell
npm --prefix backend install
npm --prefix frontend install
npm run db:push
npm run db:seed
```

Then run both development servers together from the project root:

```powershell
npm run dev
```

Vite serves the frontend on `http://localhost:5173` and proxies `/api` requests
to the backend on port `4000`. For phone testing, keep the computer and phone
on the same Wi-Fi/LAN and open the `Network` URL printed by Vite (or use the
computer's LAN IPv4 address with Vite's port). Allow Node.js through the
Windows private-network firewall if prompted. This development server is only
reachable on networks that can access the computer; a private address from a
remote or isolated environment will not work on the phone. The frontend can also be built independently
with `npm run build:frontend`; compile the API with `npm run build:backend`.
The backend and frontend can also be started separately with `npm run dev:backend`
and `npm run dev:frontend`.

The database seed creates the administrator account `admin@gst.com` /
`Admin@123`, the initial terms, activation bank details, customer service
contact channels, and six television and fridge catalog examples. The seeded
Agreement to Sell is a draft based on the supplied commercial summaries, not
approved legal wording; have qualified Nigerian counsel review it before
relying on it. Change the administrator password before using this seed account
outside a local development environment.

## API notes

- Activation receipts and installment remittances accept JPEG, PNG, or WebP
  images up to 5 MB. Files are stored privately; only the owner and an
  administrator can retrieve them.
- Product catalog and terms are available to signed-out visitors. Protected
  routes use `Authorization: Bearer <JWT>`.
- Customer service contact settings are seeded as `08108624996`,
  `08103255249`, and `gastinesupatrade@gmail.com`.
- Token packs use the built-in Fair Buy plan list. Connect a payment provider before
  enabling real-money token purchases in production.
- The activation fee is ₦2,000. Rejected receipts return an account to the
  unpaid state so the member can submit a corrected receipt.
- An approved account is charged ₦2,000 monthly. Due accounts remain locked
  until an administrator approves the submitted monthly receipt.
- Catalog plans include a 5% fee. A plan starts after Admin reviews and accepts
  the receipt for its first installment. Agents receive 2% of the total plan
  amount when a plan using their referral code is approved.
- Special Account credits are 0.5% of each installment amount and are recorded
  only when its receipt is confirmed, including the first installment when the
  plan request is approved. Activation, monthly, and token payments do not earn
  this credit. A member must redeem an assigned, single-use PIN to access the
  account; unlocking remains enabled for that member.
- After updating the Drizzle schema, apply it with `npm run db:push` before
  starting the backend.
