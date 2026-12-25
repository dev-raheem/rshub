# RSHUB — *Har Zaroorat, Ek Hi Hub!*

RSHUB is a multi-vendor e-commerce marketplace for India, priced in ₹ and GST-aware. A single
backend and database serve four products:

| Product | Location | Stack |
|---|---|---|
| **RSHUB** customer website | `apps/web` (storefront) | Next.js 16.5, React 19, Tailwind v4 |
| **RSHUB Admin** (super admin dashboard) | `apps/web` → `/admin` | same app, role-guarded |
| **RSHUB Seller** (seller dashboard and onboarding) | `apps/web` → `/seller` | same app, seller-guarded |
| **RSHUB Shopping** (Android and iOS) | `apps/mobile` | Expo SDK 58, React Native 0.88, expo-router |
| Backend API | `apps/api` | NestJS 12 (ESM), Prisma 7, PostgreSQL 16, Redis 7 |
| Shared contract | `packages/shared` | Types, zod schemas, GST/pricing engine, order state machine |

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design, and
[docs/SECURITY.md](docs/SECURITY.md), [docs/COMPLIANCE.md](docs/COMPLIANCE.md),
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and [docs/BRAND.md](docs/BRAND.md) for the rest.
Endpoint reference: Swagger at `http://localhost:4000/api/docs`, plus [docs/api/](docs/api/).

## Prerequisites

- Node.js 26 (≥ 22.18) and pnpm 12 (`corepack enable`)
- PostgreSQL 16 and Redis 7. On macOS:
  `brew install postgresql@16 redis && brew services start postgresql@16 && brew services start redis`
- Optional, for mobile: Android Studio emulator, or Xcode for the iOS simulator, plus the Expo Go app

## Quick start

```bash
pnpm install
cp .env.example .env                     # then edit: DATABASE_URL, secrets (see comments), provider keys
cp apps/web/.env.example apps/web/.env.local
createdb rshub && createdb rshub_test

pnpm db:migrate        # apply migrations (development)
pnpm db:seed           # roles, permissions, 22 categories, super admin, demo catalog
pnpm dev               # API on :4000 and website on :3000
pnpm dev:mobile        # Expo dev server (set EXPO_PUBLIC_API_URL in apps/mobile/.env)
```

Generate the two required secrets with `openssl rand -base64 32` (`DATA_ENCRYPTION_KEY`) and
`openssl rand -base64 48` (`APP_SECRET`).

**Logins after seeding:**

- Super Admin: `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env`.
- Demo accounts: see [docs/api/seed-data.md](docs/api/seed-data.md).

The website is at http://localhost:3000, the admin panel at /admin and the seller panel at /seller.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` / `dev:api` / `dev:web` / `dev:mobile` | Development servers |
| `pnpm build` | Build the shared package, API and web |
| `pnpm test` | Shared unit tests, API unit tests and API e2e tests (real Postgres `rshub_test` and Redis DB 15) |
| `pnpm typecheck` | Type-check every package |
| `pnpm db:migrate` / `db:deploy` / `db:seed` / `db:reset` | Database lifecycle |
| `pnpm --filter @rshub/web e2e` | Playwright smoke tests (API and web must be running) |

## Integrations

Every integration sits behind a provider interface. When its credentials are missing, the feature
is disabled with a clear `INTEGRATION_NOT_CONFIGURED` (503) error. In development, OTPs and emails
are printed to the API console instead.

| Integration | Purpose | Env vars | Status |
|---|---|---|---|
| Razorpay | UPI, cards, net banking, wallets; refunds; webhooks | `RAZORPAY_*` | Built. Server-side signature, amount verification and webhooks are tested with real HMAC signatures against a stubbed HTTP layer. **Live test-mode run pending your keys.** |
| Cash on Delivery | Payments | (settings) | Built and tested |
| SMTP (any provider) | Email verification, password reset, order emails | `SMTP_*` | Built; **live send pending credentials** |
| MSG91 | Mobile OTP (DLT template) | `MSG91_*` | Built; **live send pending credentials** |
| Firebase Cloud Messaging | Push notifications | `FIREBASE_*` | Built; **live push pending credentials and a device** |
| AWS S3 / Cloudflare R2 | Image and document storage | `STORAGE_DRIVER=s3`, `S3_*` | Built (local disk driver tested); **S3 live test pending** |
| Shiprocket | AWB, labels, tracking webhook | `SHIPPING_PROVIDER=SHIPROCKET`, `SHIPROCKET_*` | Built against a stubbed client; **live test pending**. Manual shipping works out of the box |
| Anthropic (Claude) | AI shopping, support and admin assistants; description generator | `ANTHROPIC_API_KEY`, `AI_MODEL` | Built against a scripted fake provider; **live test pending key** |
| Sentry | Error monitoring | `SENTRY_DSN` | Optional |

To live-test, fill in the matching variables in `.env` and restart the API. `GET /health` lists which
integrations are configured.

## Project layout

```
apps/api/        NestJS API — src/common (infrastructure), src/modules/* (features), prisma/ (schema, migrations, seed), test/ (e2e)
apps/web/        Next.js — src/app/(store) storefront · (auth) · admin · seller; src/components/ui (design system)
apps/mobile/     Expo app — src/app (expo-router screens)
packages/shared/ contract + pricing/GST engine + state machine (unit-tested)
docs/            architecture, security, compliance, deployment, brand, API reference
```

## Compliance

Read [docs/COMPLIANCE.md](docs/COMPLIANCE.md) before launch. It covers the Consumer Protection
(E-Commerce) Rules 2020, the DPDP Act 2023, GST (HSN, CGST/SGST/IGST, invoices, TCS under Section
52), TDS under Section 194-O, RBI payment rules, Legal Metrology and TRAI DLT. Items marked
⚠ REVIEW need sign-off from a lawyer and a Chartered Accountant.
