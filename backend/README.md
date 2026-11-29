# Fair Buy backend

## Run locally

1. Copy `.env.example` to `.env` and set `JWT_SECRET` to a long, random value.
2. Run `npm install`.
3. Run `npm run db:push` and `npm run db:seed`.
4. Run `npm run dev`.

The seed creates `admin@gst.com` with password `Admin@123`, the initial terms and
Fidelity Bank activation details, and sample televisions and fridges. Change the
seeded admin password before exposing this service outside a local development
setup.

Run `npm run db:push` after schema changes and `npm run db:seed` to apply the
default settings and initialize the monthly charge date for existing approved
accounts. First plan payments and monthly charge receipts require administrator
review before a plan is funded or overdue account access is restored.

The API uses SQLite at `DATABASE_URL` (default `./gst.sqlite`) and stores private
receipt images in `UPLOAD_DIR` (default `./uploads`). Receipt files are served
only to their owner or an administrator.

Set `FRONTEND_ORIGIN` to the URL hosting the frontend. The frontend Vite dev
server proxies `/api` requests to `http://localhost:4000`.
