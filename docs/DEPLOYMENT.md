# Deploying RSHUB

| Component | Recommended hosting | Notes |
|---|---|---|
| Web (`apps/web`) | Any Node host (`next build`, `output: 'standalone'`), behind the Cloudflare edge worker (section 0) | Next.js 16 App Router with Cache Components |
| API (`apps/api`) | Any container host (Render, Railway, Fly.io, AWS ECS/App Runner, Google Cloud Run, Cloudflare Containers on Workers Paid) using `apps/api/Dockerfile`, or one machine behind a Cloudflare Tunnel (section 0) | NestJS process that runs scheduled jobs |
| PostgreSQL 16 | Neon, AWS RDS or any managed Postgres | Point-in-time recovery must be on |
| Redis 7 | Upstash, ElastiCache, Redis Cloud, or a local Redis next to a single API instance | Session cache, rate limits, OTP throttles (cache only; nothing durable) |
| Object storage | AWS S3 (Mumbai region `ap-south-1`) or Cloudflare R2; local disk for a single machine | One public bucket behind a CDN, one private bucket (KYC, invoices) |
| Mobile | Expo EAS Build and Submit | Play Store and App Store |

## 0. Current hosted setup (free: Cloudflare edge + one Mac)

Site: https://rshub-web.raheemkhan458.workers.dev

| Component | Where | Config |
|---|---|---|
| Edge | Cloudflare Worker `rshub-web` (Free plan): static files + request forwarding only | `apps/web/wrangler.jsonc`, `apps/web/worker.ts` |
| Edge → Mac link | Cloudflare Tunnel `rshub-api` + two Workers VPC services: `RSHUB_API` → `127.0.0.1:4100`, `RSHUB_WEB` → `127.0.0.1:3200` | `vpc_services` in `apps/web/wrangler.jsonc` |
| Website | Next.js standalone server, `127.0.0.1:3200` | `~/.rshub-prod/web/`, `web.env`, `run-web.sh` |
| API | NestJS, `127.0.0.1:4100` | `~/.rshub-prod/app/`, `api.env`, `run-api.sh` |
| PostgreSQL | Local PostgreSQL 16, database `rshub_prod` | `DATABASE_URL` in `api.env` |
| Redis | Local Redis, database index 1 | `REDIS_URL=redis://localhost:6379/1` |
| Media + KYC files | Local disk, `~/.rshub-prod/storage` | `STORAGE_DRIVER=local` |
| Services | launchd agents `com.rshub.api`, `com.rshub.tunnel`, `com.rshub.web` (start at login, restart on crash) | `~/Library/LaunchAgents/com.rshub.*.plist` (copies in `~/.rshub-prod/launchd/`) |

Why this shape: the Workers Free plan allows ~10 ms of CPU per request. Rendering a Next.js page takes
50–1000 ms, so pages rendered inside the Worker fail with Error 1102 under any real traffic, and the API
cannot run there either (Containers need Workers Paid). The Worker therefore renders nothing:

- Requests for files in the build's `.next/static` and `public/` are served by Workers Static Assets
  (`.edge-assets`, built by `pnpm --filter @rshub/web edge:assets`) without invoking the Worker.
- `/api/v1/*` and `/media/*` go to the API, everything else to the Next.js server, through the private
  tunnel. Neither service has a public hostname or listens beyond `127.0.0.1`; the Worker is the only
  way in. Preview URLs are off (`preview_urls: false`) because they would reach the production API.
- The Worker redirects `http` to `https`, overwrites `X-Forwarded-For` with the visitor's
  `CF-Connecting-IP` (the API trusts one hop) and sets `X-Forwarded-Host`/`-Proto` for Next.js.
- `API_PUBLIC_URL`, `WEB_URL` and `CORS_ORIGINS` are the site URL; media URLs are same-origin `/media/…`.
- The mobile app uses the site as its API origin: `EXPO_PUBLIC_API_URL` = `EXPO_PUBLIC_WEB_URL` = the site URL.
- Uptime probe: `GET https://<site>/api/v1/settings/public` (200 when the tunnel, API and database are up).
  `/health` is only reachable locally.

**The site is only up while the Mac is on, awake and online.** Keep it plugged in with automatic sleep
disabled (System Settings → Battery/Energy). Back up the database (`pg_dump -Fc rshub_prod`),
`~/.rshub-prod/storage` and `~/.rshub-prod/api.env` (it holds `DATA_ENCRYPTION_KEY`; without it stored PAN
and bank numbers are unreadable). To move to an always-on host later: `pg_dump`/`pg_restore` into the new
database, copy the storage directory (or upload it to S3/R2 and rewrite the stored media URLs), then point
the VPC services (or a public URL) at the new machine.

### Releasing

From a clean checkout of the branch you want live:

```bash
scripts/release-mac.sh             # API + website + edge worker
SKIP_API=1 scripts/release-mac.sh  # website + edge only
```

It builds `@rshub/shared` and the API, deploys the API into `~/.rshub-prod/app` (`pnpm deploy --prod`; the
package.json `files` field limits it to `dist` and the Prisma schema/migrations), runs `db:deploy` against
`rshub_prod`, restarts the API, builds the website (`next build` with `API_URL=http://127.0.0.1:4100` and
`NEXT_PUBLIC_SITE_URL` = site URL), installs it in `~/.rshub-prod/web`, restarts it, then rebuilds
`.edge-assets` and runs `wrangler deploy`. The previous releases stay in `app.prev` / `web.prev`.
Restart a service by hand with `launchctl kickstart -k gui/$(id -u)/com.rshub.<api|web|tunnel>`;
logs are in `~/.rshub-prod/logs/`.

Releases come from the Mac because the Worker's static assets must match the Next.js build the Mac
serves; GitHub Actions (`ci.yml`) runs lint, type checks and tests on every push and PR.

The scheduled jobs (unpaid-order expiry every minute, payout eligibility every 10 minutes) also run once
shortly after boot, so they catch up after the machine wakes or the API restarts.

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
- `STORAGE_DRIVER=s3` with the `S3_*` variables (AWS S3 or Cloudflare R2). Local disk only works for a
  single instance (the current Mac setup).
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
is only reachable on the Mac.

**Scaling:** the API is stateless. Scheduled jobs (unpaid-order expiry and payout eligibility) take
a Postgres advisory lock, so running several replicas is safe.

### Webhooks to configure

| Provider | URL | Secret |
|---|---|---|
| Razorpay (Dashboard → Webhooks; events `payment.captured`, `payment.failed`, `payment.authorized`, `order.paid`, `refund.processed`, `refund.failed`) | `{API_PUBLIC_URL}/api/v1/webhooks/razorpay` | `RAZORPAY_WEBHOOK_SECRET` |
| Shiprocket (Settings → API → Webhooks) | `{API_PUBLIC_URL}/api/v1/webhooks/shiprocket` | `SHIPROCKET_WEBHOOK_TOKEN` (sent as `x-api-key`) |

In the section 0 setup `{API_PUBLIC_URL}` is the site URL: the edge worker forwards the raw body
unchanged, so webhook signatures still verify.

## 3. Web

Build: `API_URL=<api url> NEXT_PUBLIC_SITE_URL=<site url> pnpm --filter @rshub/web build`. Both are
build-time settings: `API_URL` is baked into the `/api/v1` and `/media` rewrites (and is also read at
runtime for server-side fetches), `NEXT_PUBLIC_SITE_URL` into canonical URLs, the sitemap and Open Graph
tags. With S3/R2 media, also set `MEDIA_BASE_URL` (the public media base) so next/image accepts it.
Run `.next/standalone/apps/web/server.js` with `PORT`/`HOSTNAME` after copying `public/` and
`.next/static` next to it (see `scripts/release-mac.sh`), or `next start`.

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
