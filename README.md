# Institute Cafe Ordering Web App

A full-stack campus cafe ordering and operations platform built with Next.js App Router on **vinext**, **Cloudflare Workers**, TypeScript, Tailwind CSS, Prisma + **Cloudflare D1**, and **Cloudflare Workers KV**.

## Features

### Customer Side
- **Account Portal (`/register`, `/login`)**: Cookie-based JWT sessions with bcrypt-hashed passwords.
- **Menu & Rankings (`/menu`)**: Categorized browsing, search, availability badges, item variant selection, and a live "Top Rated / Most Popular" leaderboard.
- **Unified Cart & Checkout (`/cart`, `/checkout`)**:
  - Mandatory Full Name + ALAM ID verification with confirmation checkbox (saves ALAM ID back to profile).
  - Cart quantity steppers and optional order notes.
  - Proposed pickup date/time validated against configured cafe pickup hours.
  - Payment QR display (blank upload placeholder until configured by admin) and mandatory payment screenshot upload (images only, max 5 MB) prior to order submission.
- **Real-Time Order Tracking (`/orders`, `/orders/[id]`)**:
  - Live timeline of `OrderEvent` updates, admin notes, and zoomable payment screenshot.
  - Interactive handling for `PAYMENT_REJECTED` (re-upload screenshot) and `TIME_CHANGE_PROPOSED` (accept suggested time or propose another).
  - Item ratings (1–5 stars + optional review text) after `COMPLETED`, editable for 24 hours.
- **Ready Alerts**: On transition to `READY_FOR_PICKUP`, the next poll fires an in-app toast + top banner, a browser `Notification`, and a short Web Audio chime.

### Admin Side
- **Live Order Queue (`/admin/dashboard`)**:
  - Top-of-page Storage Cleanup Banner with blue/yellow/red urgency transitions and one-click PDF export or manual cleanup.
  - Summary KPIs (Awaiting Review, In Progress, Ready for Pickup, Today's Revenue, Top-Rated Item) and popularity leaderboard.
  - Multi-filter live order queue showing customer Name + ALAM ID snapshots, payment screenshot lightbox, notes, and status action controls.
- **Order Detail (`/admin/orders/[id]`)**: Full timeline, customer details, admin notes, and Single Order PDF export.
- **Menu Management (`/admin/menu`)**: Create/rename/reorder/delete categories and items, manage variants with custom prices, toggle availability, and upload food photos.
- **Customer Management (`/admin/customers`)**: Search customers, edit ALAM IDs inline, mark favorites, blacklist/unblacklist with required reason, and view order history.
- **Reviews Moderation (`/admin/reviews`)**: Inspect all customer ratings, hide/unhide reviews (immediately excluded from popularity scoring), or permanently delete reviews.
- **Cafe Settings (`/admin/settings`)**: Configure cafe name, contact, pickup hours, open/closed toggle, payment QR upload, payment instructions, auto-refresh interval, notification preferences, admin password, and storage data retention policy (`dataRetentionDays`, manual cleanup).
- **PDF Activity Reports (`/api/admin/reports/pdf`)**: Filterable multi-page PDF export built with pure-JS `pdf-lib`, with cover page, summary counts, per-order breakdown, embedded PNG/JPEG payment screenshots from KV, notes, timeline, ratings, and page footers.

### Auto-Refresh & Storage Cleanup
- **Per-Device Staggered Auto-Refresh (`lib/useAutoRefresh.ts`)**: Anchored to when each browser tab opens the app, executed via a `setTimeout` chain (no stacking), and automatically paused while typing, uploading, or interacting with modals.
- **Scheduled Cleanup (`lib/cleanup.ts` + `worker/index.ts`)**: Runs hourly via Cloudflare Cron Triggers (`0 * * * *`) as well as manually from Admin Settings. Permanently deletes `COMPLETED` and `CANCELLED` orders older than `dataRetentionDays` (default 7) along with their items, events, ratings, related notifications, and uploaded screenshot objects in KV. Active orders, user accounts, menu items, and settings are never deleted.

---

## Setup & Running Locally (Cloudflare Workers Runtime)

### Prerequisites
- Node.js 22+ and npm

### Quick Start

1. Install dependencies (automatically generates Prisma Client via `postinstall`):
   ```bash
   npm install
   ```

2. Create `.dev.vars` from `.dev.vars.example` and set your secrets:
   ```bash
   cp .dev.vars.example .dev.vars
   ```
   Set `AUTH_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in `.dev.vars`. Optionally set `SEED_DEMO_CUSTOMER="true"` for local testing.

3. Apply D1 migrations locally:
   ```bash
   npm run db:d1:migrate:local
   ```

4. Start the local Workers dev server (`vinext` + Miniflare D1/KV):
   ```bash
   npm run dev
   ```

Open [http://localhost:3001](http://localhost:3001).

### Useful Scripts
- `npm run dev` — Start local Vite + Cloudflare Workers dev server on port 3001.
- `npm run build` — Generate Prisma Client and create a production Cloudflare Workers build.
- `npm run start` — Preview the built Worker locally (`vite preview`).
- `npm run deploy` — Build and deploy to Cloudflare Workers via `@vinext/cloudflare`.
- `npm run typecheck` — Generate Cloudflare binding types and run `tsc --noEmit`.
- `npm run db:d1:migrate:local` — Apply SQL migrations in `./migrations` to local simulated D1.
- `npm run db:d1:migrate:remote` — Apply SQL migrations in `./migrations` to remote Cloudflare D1.

---

## Deploying Live on Cloudflare from GitHub

1. **Push this repository to GitHub** (see `.gitignore` — `.env`, `.dev.vars`, local SQLite DBs, and build artifacts are excluded).
2. **Connect to Cloudflare Workers Builds**:
   - Open [Cloudflare Dashboard](https://dash.cloudflare.com/) -> **Workers & Pages** -> **Create** -> **Import a repository**.
   - Select your GitHub repository.
   - Set **Build command**: `npm run build`
   - Set **Deploy command**: `npx @vinext/cloudflare deploy`
3. **Configure Secrets / Environment Variables** in your Worker's **Settings -> Variables and Secrets**:
   - `AUTH_SECRET` (Secret — long random string)
   - `ADMIN_EMAIL` (Variable or Secret — initial admin login email)
   - `ADMIN_PASSWORD` (Secret — initial admin login password; change after first login in Admin Settings)
   - `SEED_DEMO_CUSTOMER` (Optional — `"false"` recommended in production)
4. **Provision & Migrate D1 / KV**:
   - On first `npx @vinext/cloudflare deploy` (or `cf deploy`), Cloudflare provisions the `DB` D1 database (`alam-cafe-db`) and `UPLOADS_KV` KV namespace declared in `cloudflare.config.ts`.
   - Record the provisioned `id` values in `cloudflare.config.ts` if prompted, and optionally run `npm run db:d1:migrate:remote` (the Worker also auto-initializes missing D1 tables on first request).
5. **Customizing the Public URL**:
   - Under **Workers & Pages -> Settings -> Domains & Routes**, attach a custom domain or configure your account's `workers.dev` subdomain.

---

## Architecture Notes

1. **Database (Cloudflare D1 + Prisma)**: `prisma/schema.prisma` targets SQLite/D1 via `@prisma/adapter-d1` (`lib/prisma.ts`) with per-request `PrismaClient` instantiation from `cloudflare:workers` `env.DB`.
2. **File Uploads (Cloudflare Workers KV)**: Food photos, payment QR codes, and payment screenshots are validated (PNG, JPEG, WEBP, GIF up to 5 MB) and stored in `UPLOADS_KV` with strongly consistent asset tracking in D1 `UploadAsset`, served via `/api/uploads/[filename]`.
3. **PDF Generation (`pdf-lib`)**: Pure-JS PDF rendering in `lib/pdf.ts` without Node `fs` dependencies, embedding PNG/JPEG screenshots fetched from KV and gracefully rendering `"Screenshot unavailable"` for missing or unsupported formats (e.g., WebP/GIF).
4. **Currency & Timezone**: Prices are displayed in USD (`$`) with 2 decimal places. Pickup hours (`HH:MM`) are validated against local wall-clock pickup times submitted from the browser.
5. **ALAM ID Format**: Validated as 4–30 alphanumeric characters (`[A-Za-z0-9]{4,30}`).
