# Deploying RSHUB

| Component | Recommended hosting | Notes |
|---|---|---|
| Web (`apps/web`) | **Netlify** (Next.js runtime, section 0), or any Node host (`next build`, `output: 'standalone'`) | Next.js 16 App Router with Cache Components |
| API (`apps/api`) | **Netlify Function** (section 0), or any container host (Render, Railway, Fly.io, AWS ECS/App Runner, Google Cloud Run) using `apps/api/Dockerfile` | NestJS process that runs scheduled jobs |
| PostgreSQL 16 | Neon, AWS RDS or any managed Postgres | Point-in-time recovery must be on |
| Redis 7 | Upstash, ElastiCache, Redis Cloud, or a local Redis next to a single API instance | Session cache, rate limits, OTP throttles (cache only; nothing durable) |
| Object storage | AWS S3 (Mumbai region `ap-south-1`) or Cloudflare R2; local disk for a single machine | One public bucket behind a CDN, one private bucket (KYC, invoices) |
| Mobile | Expo EAS Build and Submit | Play Store and App Store |

## 0. Current hosted setup (free: Netlify + Neon)

Site: **https://rshub-918.netlify.app** (always on; nothing runs on a local machine)

| Component | Where | Config |
|---|---|---|
| Website | Netlify project `rshub-918`, Next.js runtime | `apps/web/netlify.toml` |
| API | Netlify project `rshub-api` (https://rshub-api.netlify.app), Netlify Function `api` | `apps/api/netlify.toml`, `apps/api/netlify/functions/api.mjs` |
| Scheduled jobs | Netlify scheduled function `run-jobs` (every 10 min) → `POST /api/v1/internal/jobs` (`x-jobs-secret`) | `apps/api/netlify/functions/run-jobs.mjs`, `JOBS_SECRET` |
| PostgreSQL | Neon (free, `aws-us-east-2`, next to the functions) | `DATABASE_URL` (secret env var on `rshub-api`); migrations from `~/.rshub-netlify/db.env` |
| Redis | none: `REDIS_URL=memory://` (in-process store, `src/common/redis/memory-redis.ts`) | see below |
| Media + KYC files | Netlify Blobs on `rshub-api`, stores `media` (public, served at `/media/*`) and `private` | `STORAGE_DRIVER=netlify-blobs` |

How it fits together:

- The website proxies `/api/v1/*` and `/media/*` to the API project (`[[redirects]]` with status 200 in
  `apps/web/netlify.toml`), so the browser talks to the API same-origin: cookies stay first-party and CSRF
  stays simple. `WEB_URL`, `API_PUBLIC_URL` and `CORS_ORIGINS` on the API are the site URL.
- Netlify starts functions with `--no-experimental-require-module`, which breaks CommonJS packages that
  require ESM ones (`@nestjs/throttler` → `@nestjs/common`). The `api` function therefore forks the NestJS
  app (`dist/serverless-child.js`) once per function instance with default Node flags and forwards each
  request to it over loopback. It sets `X-Forwarded-For` to the client IP and passes the per-invocation
  Netlify Blobs context in an internal header. `AWS_LAMBDA_JS_RUNTIME=nodejs24.x` pins the runtime.
- Without Redis, caches and rate limits are per function instance. Sessions and user permissions are then
  never cached (`RedisService.shared`), so logout, suspension and role changes apply immediately.
  Rate limits are approximate, because each warm instance counts its own requests.
- Only Linux x64 builds of native packages go into the function (`included_files` in `apps/api/netlify.toml`;
  `supportedArchitectures` in `pnpm-workspace.yaml` installs them on a Mac).
- Cold starts: the first request after the API has been idle takes ~10 s (Node + Nest boot, Neon wake-up);
  warm requests take 1–2 s from India (the functions and database are in the US East region).
- The Neon database was created as a claimable project: claim it into a Neon account (run
  `npx neon@latest claim accept autumn-firefly-40043230` and open the link) or it expires.
- The mobile app uses the site as its API origin: `EXPO_PUBLIC_API_URL` = `EXPO_PUBLIC_WEB_URL` = the site URL.

### Releasing

```bash
scripts/deploy-netlify.sh          # draft deploys of API and website (preview URLs)
scripts/deploy-netlify.sh --prod   # migrations on Neon, then API and website to production
```

Migrations run from the Mac with `~/.rshub-netlify/db.env` (chmod 600, `DATABASE_URL` = Neon direct URL).
Site env vars live on the Netlify projects (`netlify env:list --filter @rshub/api`); secrets
(`APP_SECRET`, `DATA_ENCRYPTION_KEY`, `DATABASE_URL`, `JOBS_SECRET`) are write-only secret values.
To deploy on every push, connect the repository in the Netlify UI (`netlify init` in a terminal) and set
the base directories `apps/api` and `apps/web`.

The scheduled jobs also run once shortly after the API boots, so they catch up after idle periods.

## 1. Database and Redis

1. Create a PostgreSQL 16 database in an Indian region if you can (data residency). The `pg_trgm` and
   `unaccent` extensions must be allowed; migrations create them.
2. Create Redis and note the `rediss://` URL.
3. Apply migrations as a **release step**, before the new API version receives traffic:
   ```bash
   DATABASE_URL=... pnpm --filter @rshub/api db:deploy        # prisma migrate deploy
   DATABASE_URL=... SEED_DEMO=false pnpm --filter @rshub/api db:seed   # roles, permissions, categories, super admin (idempotent)
   ```
   Seed demo data (`SEED_DEMO` unset) only in staging.

## 2. API

Build from the **repo root**:

```bash
docker build -f apps/api/Dockerfile -t rshub-api .
```

Set every variable from `.env.example`. In production:

- `NODE_ENV=production`, `API_PUBLIC_URL=https://api.rshub.in`, `WEB_URL=https://rshub.in`,
  `CORS_ORIGINS=https://rshub.in,https://www.rshub.in`
- `DATA_ENCRYPTION_KEY`: 32 random bytes in base64. **Back it up securely.** Losing it makes the
  stored PAN and bank numbers unreadable.
- `APP_SECRET`: 48+ random bytes.
- `STORAGE_DRIVER=s3` with the `S3_*` variables (AWS S3 or Cloudflare R2). On Netlify use `STORAGE_DRIVER=netlify-blobs`. Local
  disk only works for a single long-running instance.
- `TRUST_PROXY`: the number of proxies or load balancers in front of the API, so client IPs and rate
  limits are correct.
- `API_PORT`: leave it unset on hosts that inject `PORT` (Render, Cloud Run, Cloudflare Containers);
  the API binds `API_PORT` when set, otherwise `PORT`, otherwise 4000.
- `API_HOST=127.0.0.1` when only a local tunnel or reverse proxy should reach the API.
- `SMTP_*` and `MSG91_*`. In production these are **required** for email verification, password
  reset and OTP; the endpoints return 503 when they are missing.
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (live keys only after KYC).
- Optional: `FIREBASE_*` (push), `SHIPROCKET_*` with `SHIPPING_PROVIDER=SHIPROCKET`,
  `ANTHROPIC_API_KEY` (AI), `SENTRY_DSN`.

Health check: `GET /health` (outside `/api/v1`). It returns 200 when the database and Redis are
reachable, and also reports which integrations are configured (never secrets). In the section 0 setup it
is also served by the Netlify `api` function (https://rshub-api.netlify.app/health).

**Scaling:** the API is stateless. Scheduled jobs (unpaid-order expiry and payout eligibility) take
a Postgres advisory lock, so running several replicas is safe.

### Webhooks to configure

| Provider | URL | Secret |
|---|---|---|
| Razorpay (Dashboard → Webhooks; events `payment.captured`, `payment.failed`, `payment.authorized`, `order.paid`, `refund.processed`, `refund.failed`) | `{API_PUBLIC_URL}/api/v1/webhooks/razorpay` | `RAZORPAY_WEBHOOK_SECRET` |
| Shiprocket (Settings → API → Webhooks) | `{API_PUBLIC_URL}/api/v1/webhooks/shiprocket` | `SHIPROCKET_WEBHOOK_TOKEN` (sent as `x-api-key`) |

In the section 0 setup `{API_PUBLIC_URL}` is the site URL: the Netlify proxy forwards the raw body
unchanged, so webhook signatures still verify.

## 3. Web

Build: `API_URL=<api url> NEXT_PUBLIC_SITE_URL=<site url> pnpm --filter @rshub/web build`. Both are
build-time settings: `API_URL` is baked into the `/api/v1` and `/media` rewrites (and is also read at
runtime for server-side fetches), `NEXT_PUBLIC_SITE_URL` into canonical URLs, the sitemap and Open Graph
tags. With S3/R2 media, also set `MEDIA_BASE_URL` (the public media base) so next/image accepts it.
Run `.next/standalone/apps/web/server.js` with `PORT`/`HOSTNAME` after copying `public/` and
`.next/static` next to it, or `next start`. On Netlify (section 0) the Next.js runtime handles this.

Because the browser calls `/api/v1/*` on the web origin, cookies stay first-party. Leave
`COOKIE_DOMAIN` empty unless you serve the API directly to browsers from a sibling subdomain.
For a custom domain, add it to the Worker (Workers custom domain) and update `NEXT_PUBLIC_SITE_URL`,
plus the API's `WEB_URL`, `API_PUBLIC_URL` and `CORS_ORIGINS`.

## 4. Storage

- **Public bucket:** product, brand and banner images, behind a CDN (CloudFront or R2 public URL)
  and set as `S3_PUBLIC_BASE_URL`. Objects are immutable, with long cache lifetimes.
- **Private bucket:** KYC documents and invoice PDFs. Block all public access; the API serves them
  through presigned URLs (5 minutes).

## 5. Mobile (Expo EAS)

```bash
cd apps/mobile
npx eas-cli@latest login
npx eas-cli@latest build:configure
EXPO_PUBLIC_API_URL=https://rshub.in npx eas-cli@latest build --platform android --profile production   # the site URL (section 0)
EXPO_PUBLIC_API_URL=https://rshub.in npx eas-cli@latest build --platform ios --profile production
npx eas-cli@latest submit --platform android   # Play Console service account
npx eas-cli@latest submit --platform ios       # App Store Connect API key
```

For push notifications, add `google-services.json` (Android) and upload the APNs key to Firebase
(iOS). The API sends through FCM using the `FIREBASE_*` service-account variables. See
`apps/mobile/README.md`.

## 6. Backups and disaster recovery

- **Postgres:** keep managed point-in-time recovery on (7–35 days) and take a nightly logical dump to
  a separate account or bucket (`pg_dump -Fc` with 30 days of retention). Run a restore drill every
  quarter.
- **Object storage:** turn on versioning for the private bucket and replicate it across regions if
  required.
- **Secrets:** keep `DATA_ENCRYPTION_KEY` and `APP_SECRET` in a secrets manager, with an offline
  escrow copy.
- **Redis** holds only caches, throttles and short-lived state, so losing it is safe; users may need
  to sign in again only if session rows are also lost.

## 7. Monitoring

- Error tracking: Sentry (`SENTRY_DSN`) on the API.
- Logs: in production the API writes structured JSON logs, each with an `x-request-id`; ship stdout
  to your log platform.
- Uptime: probe `/health` (or, in the section 0 setup, `https://<site>/api/v1/settings/public`).
- Business alerts to configure: payment webhook failures (`WebhookEvent.status = FAILED`), refunds
  stuck in PENDING, and payouts waiting for approval.

## 8. Go-live checklist

- [ ] Every ⚠ REVIEW item in [COMPLIANCE.md](COMPLIANCE.md) is signed off by counsel and a CA.
- [ ] Legal entity and grievance officer details are set (Admin → Settings → Legal).
- [ ] Razorpay is in live mode, the webhook is registered, and a test payment, refund and webhook
      have been verified.
- [ ] The SMTP sender domain has SPF, DKIM and DMARC records, and the MSG91 DLT template is approved.
- [ ] S3 buckets and CDN are configured and `STORAGE_DRIVER=s3`.
- [ ] The Super Admin password is rotated and the seed admin email changed. Enforce strong staff
      passwords; 2FA is on the roadmap.
- [ ] Backups are taken and a restore has been tested.
- [ ] Load-test checkout and search, and set Redis and DB connection pool sizes.
