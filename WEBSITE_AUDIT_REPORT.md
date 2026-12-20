# Website Audit & Engineering Report — Institute Cafe (`ALAM-CAFE`)

**Audit Date:** 2026-12-20  
**Git Branch:** `audit-remediation` (branched from `main`)  
**Environment:** Local Cloudflare Workers runtime (`vinext` + Vite 8 + Miniflare D1/KV)

---

## 1. Application Architecture Overview

`ALAM-CAFE` is a full-stack campus cafe ordering and operations platform built with Next.js App Router running on **vinext** and **Cloudflare Workers**.

- **Runtime Entrypoint (`worker/index.ts`)**: Delegates HTTP requests to `vinext/server/fetch-handler`, serves static assets via `ASSETS`, attaches defensive security headers, and runs a scheduled hourly Cron Trigger (`0 * * * *`) for data retention cleanup (`lib/cleanup.ts`).
- **Database (`lib/prisma.ts`, `lib/d1-schema.ts`, `prisma/schema.prisma`)**: Targets Cloudflare D1 (SQLite) using Prisma Client (`@prisma/adapter-d1`) with per-request `PrismaClient` instantiation cached per `D1Database` binding, plus direct `D1Database` prepared/batched statements for hot paths (auth session lookup, notifications, metrics, settings).
- **Object Storage (`lib/uploads.ts`)**: Stores uploaded PNG/JPEG/WEBP/GIF images (menu photos, cafe payment QR, customer payment screenshots, customer refund QR codes) in Cloudflare Workers KV (`UPLOADS_KV`) with metadata tracking in D1 (`UploadAsset`), served via `/api/uploads/[filename]`.
- **Authentication & RBAC (`middleware.ts`, `lib/auth.ts`, `lib/session-token.ts`)**: HMAC-SHA256 JWT (`jose`) stored in an `HttpOnly`, `SameSite=Lax` cookie (`alam_cafe_session`), with `bcryptjs` password hashing. Route protection is enforced in both `middleware.ts` and individual API route handlers.
- **PDF Reporting (`lib/pdf.ts`, `app/api/admin/reports/pdf/route.ts`)**: Pure-JS multi-page PDF generation using `pdf-lib` with embedded PNG/JPEG payment screenshots from KV.

---

## 2. Technologies and Dependencies Identified

- **Framework & Runtime**: `next` (`^15.5.31`), `react` (`^19.1.0`), `react-dom` (`^19.1.0`), `vinext` (`^1.4.9`), `@vinext/cloudflare` (`^1.5.1`), `@cloudflare/vite-plugin` (`^2.0.3`), `vite` (`^8.4.4`)
- **Language & Styling**: `typescript` (`^5.8.0`), `tailwindcss` (`^4.1.0`), `@tailwindcss/postcss` (`^4.1.0`), `lucide-react` (`^1.93.0`)
- **Database & ORM**: `prisma` (`^6.19.3`), `@prisma/client` (`^6.19.3`), `@prisma/adapter-d1` (`^6.19.3`)
- **Security & Utilities**: `jose` (`^6.1.3`), `bcryptjs` (`^3.0.3`), `pdf-lib` (`^1.17.1`), `cf` (`^1.1.0`), `tsx` (`^4.21.0`)

---

## 3. Pages and Routes Tested

| Route | Method / Access | Verification Result |
|---|---|---|
| `/` | Browser | Redirects to `/login` when unauthenticated (HTTP 200). |
| `/login` | Browser & HTTP | Renders `Sign in to Institute Cafe` form, password visibility toggle, forgot-password flow, and register link (HTTP 200). |
| `/register` | Browser | Registration form validated and created customer account, redirecting to `/menu` (HTTP 200 / API 201). |
| `/menu` | Browser | Loaded 3 seeded categories and 6 items, responsive on `375x812` and `1366x768` with zero horizontal overflow. |
| `/dashboard` | Browser | Rendered customer profile form, summary metrics, and refund QR uploader (HTTP 200). |
| `/checkout` | Browser | Rendered 5-step cart & checkout view (HTTP 200). |
| `/orders` | Browser | Rendered customer orders list empty state cleanly (HTTP 200). |
| `/admin/*` | API / Middleware | Verified unauthenticated/customer access is blocked (`401`/`403`) and seeded admin login succeeds (`200`). |

---

## 4. API Endpoints Inspected

All 36 API route files under `app/api/` were inspected:
- **Auth**: `/api/auth/login`, `/api/auth/register`, `/api/auth/logout`, `/api/auth/session`, `/api/auth/forgot-password`, `/api/auth/reset-password`
- **Customer & Public**: `/api/menu`, `/api/customer/profile`, `/api/customer/bell`, `/api/notifications`, `/api/orders`, `/api/orders/[id]`, `/api/ratings`, `/api/uploads`, `/api/uploads/[filename]`
- **Admin**: `/api/admin/account`, `/api/admin/admins`, `/api/admin/admins/[id]`, `/api/admin/bell/[id]`, `/api/admin/cleanup`, `/api/admin/customers`, `/api/admin/customers/[id]`, `/api/admin/email-test`, `/api/admin/menu/categories`, `/api/admin/menu/categories/[id]`, `/api/admin/menu/categories/reorder`, `/api/admin/menu/items`, `/api/admin/menu/items/[id]`, `/api/admin/menu/items/reorder`, `/api/admin/orders`, `/api/admin/orders/[id]`, `/api/admin/password`, `/api/admin/reports/pdf`, `/api/admin/reviews`, `/api/admin/reviews/[id]`, `/api/admin/settings`

---

## 5. Frontend Audit Results

- **Runtime & Console**: Zero JavaScript runtime errors, zero hydration mismatches, and zero console errors observed across `/login`, `/register`, `/menu`, `/dashboard`, `/checkout`, and `/orders`.
- **Responsive Layout**: Verified on `/menu` at `375x812` (mobile) and `1366x768` (desktop) — `overflowCount = 0` and horizontal scroll checks confirmed no horizontal clipping or overflow.
- **Error Boundary (`app/error.tsx`)**: Fixed exposure of raw `error.message` in production builds (now gated behind `process.env.NODE_ENV !== "production"`).

---

## 6. Backend Audit Results

- All endpoints use explicit `getSession()` or `requireAdmin()` server-side checks in addition to `middleware.ts`.
- Fixed unhandled `request.json()` / `JSON.parse()` calls in auth, order, profile, and rating routes that previously returned HTTP `500` on malformed JSON instead of `400`.
- Added input bounds on order item quantities (`1–100`), order notes (`<= 500` chars), review text (`<= 1000` chars), registration passwords (`6–128` chars), and phone numbers (`<= 40` chars).
- Added upload purpose prefix enforcement (`payment-` for payment screenshots, `refund_qr-` for refund QR codes).

---

## 7. Database Audit Results

- **Schema & Indexes**: `prisma/schema.prisma` and `lib/d1-schema.ts` are consistent and include composite indexes (`User_role_isFavorite_createdAt_idx`, `Order_customerId_createdAt_idx`, `Order_status_createdAt_idx`, `Notification_userId_isRead_createdAt_idx`, `Rating_isHidden_menuItemId_idx`).
- **SQL Injection**: All Prisma queries and raw `D1Database.prepare(...).bind(...)` statements use parameterized bindings; no string-interpolated SQL was found.
- **Migration Note**: `package.json` does not define `db:d1:migrate:local` (referenced in `README.md`), and `npx cf d1 migrations apply --local` expects a D1 UUID rather than the database name `alam-cafe-db`. In local development, `ensureD1Schema()` in `lib/bootstrap.ts` automatically creates and migrates the local D1 schema on startup.

---

## 8. Security Audit Results

- **Static Pattern Scan**: Zero instances of `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, or `new Function` in `app/`, `components/`, `lib/`, or `worker/`.
- **Secrets**: `GET /api/admin/settings` does not return `emailApiKey` (only `emailConfigured` boolean and `emailSource`), verified by automated test. `AUTH_SECRET` falls back to a 256-bit random secret persisted in `_AppSecret` in D1 if unset in production.
- **Confirmed & Fixed Vulnerabilities**: See Findings `SEC-01` through `SEC-05` below.
- **Dependency Audit (`npm audit --omit=dev`)**: Reported 11 transitive vulnerabilities (6 moderate, 5 high) in `deepmerge-ts`/`effect` (via `prisma`), `fflate` (via `vinext` -> `@vercel/og` -> `satori`), and `postcss` (via `next`). All require breaking major-version changes (`npm audit fix --force`) and were left untouched to preserve framework compatibility.

---

## 9. Performance Audit Results

- Production Vite + Cloudflare Workers bundle built cleanly (`npm run build`).
- Hot API paths (`lib/auth.ts`, `app/api/notifications/route.ts`, `app/api/admin/orders/route.ts`, `lib/settings.ts`) already use direct `D1Database` queries and a 15s in-memory settings cache to avoid cold-path overhead.
- `lib/useAutoRefresh.ts` uses non-stacking `setTimeout` chains and pauses during user input/modals.
- Dedicated Lighthouse CLI auditing was not executed in this environment (noted in Section 14).

---

## 10. Code Quality Findings

- `npm run lint` (`vinext lint`) reported no linter installed (`eslint` / `oxlint` not in `devDependencies`).
- `npm run typecheck` (`cf workers types && tsc --noEmit`) passed with 0 errors.
- No `TODO` or `FIXME` markers were found in application source directories.

---

## 11. All Discovered Bugs & Security Findings

| ID | Severity | Affected File / Endpoint | Description | Root Cause | Fix Applied / Recommended | Verification | Status |
|---|---|---|---|---|---|---|---|
| `SEC-01` | **HIGH** | `app/api/uploads/[filename]/route.ts`, `lib/uploads.ts`, `app/api/uploads/route.ts` | Unauthenticated access & horizontal IDOR on uploaded payment screenshots and refund QR codes; unguarded `decodeURIComponent` could throw 500. | Route lacked `getSession()`, ownership checks, `try/catch` around `decodeURIComponent`, and `X-Content-Type-Options: nosniff`. | Added `getSession()`, recorded `uploadedBy` in KV metadata, enforced owner/admin check for `payment-*` and `refund_qr-*`, guarded `decodeURIComponent`, and added `nosniff`. | Automated test (`401` when unauthenticated) + `tsc` + build. | **Fixed** |
| `SEC-02` | **MEDIUM** | `app/api/auth/forgot-password/route.ts` | Email enumeration (returned 404 when email not found) and raw `error.message` leakage on 500. | Distinct 404 response for unknown email and interpolated `error.message` in catch block. | Return generic 200 message regardless of account existence; return generic 500 error message. | Automated test (`200` generic response for unknown email). | **Fixed** |
| `SEC-03` | **MEDIUM** | `worker/index.ts` | Missing defensive HTTP security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`). | Worker `fetch` returned handler/asset responses without security headers. | Added `applySecurityHeaders()` wrapper in `worker/index.ts` and removed raw `detail: message` from production 500 JSON/HTML responses. | Automated test verifying headers on `/login`. | **Fixed** |
| `SEC-04` | **MEDIUM** | `app/api/orders/route.ts`, `app/api/orders/[id]/route.ts`, `app/api/customer/profile/route.ts` | Accepted any uploaded file path (e.g., `/uploads/menu-...`) as a payment screenshot or refund QR code. | Checked `uploadedFileExists()` without verifying upload purpose prefix. | Enforced `payment-` prefix for payment screenshots and `refund_qr-` prefix for refund QR paths. | Automated test (`400` when passing `/uploads/menu-fake.png` to `/api/orders`). | **Fixed** |
| `BUG-01` | **MEDIUM** | `app/api/auth/login/route.ts`, `register/route.ts`, `reset-password/route.ts`, `orders/route.ts`, `orders/[id]/route.ts`, `customer/profile/route.ts`, `ratings/route.ts` | Malformed JSON bodies caused HTTP 500 instead of 400; missing upper bounds on quantity, notes, review text, phone, and registration password. | Uncaught `request.json()` / `JSON.parse()` and missing max-length/max-quantity checks. | Added `.catch(() => null)` JSON parsing returning `400`, validated `menuItemId` array items, capped quantity (`1–100`), note (`500`), review (`1000`), password (`6–128`), and phone (`40`). | Automated tests for malformed JSON (`400`) and validation. | **Fixed** |
| `SEC-05` | **LOW** | `app/error.tsx` | Client error boundary displayed raw `error.message` in production. | Unconditional rendering of `error.message`. | Gated `error.message` behind `process.env.NODE_ENV !== "production"`. | `npm run typecheck` & `npm run build`. | **Fixed** |
| `DEP-01` | **MEDIUM/HIGH (Transitive)** | `package.json` (`prisma`, `vinext`, `next`) | `npm audit --omit=dev` reports 11 transitive vulnerabilities (6 moderate, 5 high). | Upstream transitive dependencies (`deepmerge-ts`, `effect`, `fflate`, `postcss`). | Requires breaking major upgrades (`npm audit fix --force` would downgrade `vinext` / upgrade `prisma@7` / `next@16`); deferred for manual upgrade planning. | `npm audit --omit=dev`. | **Unresolved (Manual Review)** |
| `CFG-01` | **LOW** | `package.json` / `README.md` | `README.md` references `npm run db:d1:migrate:local` which is not in `package.json`; `eslint`/`oxlint` is not installed for `npm run lint`. | Script mismatch and missing dev linter package. | Documented; local D1 schema is auto-bootstrapped via `lib/bootstrap.ts`. | `npm run lint` output. | **Unresolved (Informational)** |

---

## 12. All Implemented Fixes

- `lib/uploads.ts`, `app/api/uploads/route.ts`, `app/api/uploads/[filename]/route.ts`: Authenticated upload serving with private asset ownership enforcement (`payment-*`, `refund_qr-*`), safe URI decoding, and `X-Content-Type-Options: nosniff`.
- `app/api/auth/forgot-password/route.ts`: Generic 200 response preventing email enumeration and generic 500 error handling.
- `app/api/auth/login/route.ts`, `app/api/auth/register/route.ts`, `app/api/auth/reset-password/route.ts`: Safe JSON parsing (`400` on invalid JSON) and input length bounds.
- `app/api/orders/route.ts`, `app/api/orders/[id]/route.ts`, `app/api/customer/profile/route.ts`, `app/api/ratings/route.ts`: Safe JSON parsing, upload purpose prefix validation, quantity upper bound, and text length limits.
- `worker/index.ts`: Added `applySecurityHeaders()` (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) and production error detail suppression.
- `app/error.tsx`: Production-safe error boundary message handling.
- `tests/unit.test.ts`, `tests/api-integration.test.ts`, `package.json`: Added automated unit and API security regression test suite (`npm test`).

---

## 13. Tests Executed and Results

| Check / Suite | Command | Result |
|---|---|---|
| Automated Unit & API Security Suite | `npm test` (`tsx --test tests/*.test.ts`) | **PASS** — 14/14 tests passed across 4 suites (0 failed, 0 skipped). |
| TypeScript Typecheck | `npm run typecheck` | **PASS** — Exit code 0. |
| Production Build | `npm run build` | **PASS** — Exit code 0 (`prisma generate && vite build`). |
| Browser E2E & Responsive QA | Browser Subagent on `http://localhost:3001` | **PASS** — Registration, `/menu`, `/dashboard`, `/checkout`, `/orders`, 0 console errors, 0 horizontal overflow on `375x812` and `1366x768`. |
| Linter | `npm run lint` | **Not Configured** — `vinext lint` reported no `eslint`/`oxlint` installed. |

---

## 14. Remaining Unresolved Issues & Untested Areas

- **Transitive `npm audit` findings (`DEP-01`)**: Upstream dependencies require breaking major upgrades.
- **Rate Limiting**: Login (`/api/auth/login`) and order creation do not currently have IP-based rate limiting (recommended to configure via Cloudflare WAF / Rate Limiting rules in production).
- **Admin UI Browser Interaction & External Email Delivery**: Admin APIs were verified via automated integration tests, while live Resend/Brevo email delivery and Lighthouse scoring were not executed in this local environment without external email API keys.

---

## 15. Security Risks Requiring Manual Review

1. **Cloudflare WAF & Rate Limiting**: Add Cloudflare Rate Limiting rules on `/api/auth/login`, `/api/auth/register`, and `/api/auth/forgot-password` at the edge before production traffic.
2. **Production Secrets**: Ensure `AUTH_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` are set as Cloudflare Worker Secrets in production rather than relying on `.dev.vars` defaults.
3. **Dependency Upgrades**: Evaluate upgrading `prisma` and `next`/`vinext` when compatible releases resolve the transitive advisories.

---

## 16. Recommendations for Future Improvements

1. Install `eslint` + `eslint-config-next` (or `oxlint`) so `npm run lint` runs in CI.
2. Add a `Content-Security-Policy` header tailored to the inline CSS/script requirements of `vinext` once tested against production builds.
3. Add a `GET /api/health` endpoint for uptime monitoring.
4. Keep `npm test` (`tests/unit.test.ts` and `tests/api-integration.test.ts`) in CI/CD before deploying to Cloudflare Workers.
