# Deploying RSHUB

| Component | Recommended hosting | Notes |
|---|---|---|
| Web (`apps/web`) | **Cloudflare Workers** (OpenNext), see section 0 | Next.js 16 App Router; also runs on any Node host |
| API (`apps/api`) | Any container host (Cloudflare Containers on Workers Paid, Render, Railway, Fly.io, AWS ECS/App Runner, Google Cloud Run) using `apps/api/Dockerfile`, or one machine behind a Cloudflare Tunnel (section 0) | NestJS process that runs scheduled jobs |
| PostgreSQL 16 | Neon, AWS RDS or any managed Postgres | Point-in-time recovery must be on |
| Redis 7 | Upstash, ElastiCache, Redis Cloud, or a local Redis next to a single API instance | Session cache, rate limits, OTP throttles (cache only; nothing durable) |
| Object storage | AWS S3 (Mumbai region `ap-south-1`) or Cloudflare R2; local disk for a single machine | One public bucket behind a CDN, one private bucket (KYC, invoices) |
| Mobile | Expo EAS Build and Submit | Play Store and App Store |

## 0. Current hosted setup (free: Cloudflare + one Mac)

| Component | Where | Config |
|---|---|---|
| Web | Cloudflare Workers `rshub-web`, PR previews | `apps/web/wrangler.jsonc`, `apps/web/worker.ts`, `.github/workflows/cloudflare-web.yml` |
| Web → API link | Cloudflare Tunnel `rshub-api` + Workers VPC service, binding `RSHUB_API` | `vpc_services` in `apps/web/wrangler.jsonc` |
| API | `node dist/main.js` on the Mac, bound to `127.0.0.1:4100` (not reachable from the LAN or internet) | `~/.rshub-prod/api.env`, `~/.rshub-prod/run-api.sh` |
| PostgreSQL | Local PostgreSQL 16, database `rshub_prod` | `DATABASE_URL` in `api.env` |
| Redis | Local Redis, database index 1 | `REDIS_URL=redis://localhost:6379/1` |
| Media + KYC files | Local disk, `~/.rshub-prod/storage` | `STORAGE_DRIVER=local` |

The Cloudflare Workers Free plan cannot run this API itself (10 ms CPU per request; Containers need
Workers Paid), so the API runs on one machine and the website reaches it privately:

- `apps/web/worker.ts` sends every `/api/v1/*` and `/media/*` request to the `RSHUB_API` Workers VPC
  binding, which goes through the Cloudflare Tunnel to `127.0.0.1:4100` on the Mac. Server Components use
  the same binding (`src/lib/api-fetch.cloudflare.ts`). The API has no public hostname; the website is its
  only front door, so `API_PUBLIC_URL`, `WEB_URL` and `CORS_ORIGINS` are all the website URL.
- The worker sets `X-Forwarded-For` to the visitor's `CF-Connecting-IP`; the API trusts one hop.
- The mobile app uses the website as its API origin: `EXPO_PUBLIC_API_URL=https://rshub-web.<subdomain>.workers.dev`.
- On Cloudflare the website fetches catalogue data on every request (the Free plan's incremental cache is
  read-only build output), and the API caches it in Redis.
- **The site is only up while the Mac is on, awake and online.** Keep it plugged in with sleep disabled
  (System Settings → Battery/Energy → prevent automatic sleeping), and back up `rshub_prod` and
  `~/.rshub-prod/storage`. Moving to an always-on host later only changes where the API runs: point a
  Tunnel (or a public URL) at it and seed a managed Postgres.

Release (API): `pnpm --filter @rshub/shared build && pnpm --filter @rshub/api build`, then
`pnpm deploy --legacy --filter @rshub/api --prod ~/.rshub-prod/app` (plus `dist`, `prisma`,
`prisma.config.ts`, as in the Dockerfile), run `db:deploy` with `api.env` loaded, and restart the API.
Release (web): push to `main` (CI), or `pnpm --filter @rshub/web cf:deploy` with `API_URL=http://rshub-api.internal`.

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
- `API_HOST=127.0.0.1` when only a local tunnel or reverse proxy should reach the API.
- `SMTP_*` and `MSG91_*`. In production these are **required** for email verification, password
  reset and OTP; the endpoints return 503 when they are missing.
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (live keys only after KYC).
- Optional: `FIREBASE_*` (push), `SHIPROCKET_*` with `SHIPPING_PROVIDER=SHIPROCKET`,
  `ANTHROPIC_API_KEY` (AI), `SENTRY_DSN`.

Health check: `GET /health`. It returns 200 when the database and Redis are reachable, and also
reports which integrations are configured (never secrets).

**Scaling:** the API is stateless. Scheduled jobs (unpaid-order expiry and payout eligibility) take
a Postgres advisory lock, so running several replicas is safe.

### Webhooks to configure

| Provider | URL | Secret |
|---|---|---|
| Razorpay (Dashboard → Webhooks; events `payment.captured`, `payment.failed`, `payment.authorized`, `order.paid`, `refund.processed`, `refund.failed`) | `https://api.rshub.in/api/v1/webhooks/razorpay` | `RAZORPAY_WEBHOOK_SECRET` |
| Shiprocket (Settings → API → Webhooks) | `https://api.rshub.in/api/v1/webhooks/shiprocket` | `SHIPROCKET_WEBHOOK_TOKEN` (sent as `x-api-key`) |

## 3. Web on Cloudflare Workers

1. `.github/workflows/cloudflare-web.yml` builds with OpenNext and deploys: PR → preview alias
   `pr-<n>`, `main` → production. It needs the `CLOUDFLARE_API_TOKEN` secret and the
   `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_WORKERS_SUBDOMAIN` variables.
2. Runtime vars live in `apps/web/wrangler.jsonc`: `NEXT_PUBLIC_SITE_URL`, `API_URL` (internal origin
   when the API is behind the `RSHUB_API` VPC binding; a public `https://api…` URL otherwise) and,
   with S3/R2, `MEDIA_BASE_URL` (public media base, for next/image).
3. For a custom domain, add it as a Workers custom domain and update `NEXT_PUBLIC_SITE_URL`, plus the
   API's `WEB_URL`, `API_PUBLIC_URL` and `CORS_ORIGINS`.

Because the browser calls `/api/v1/*` on the web origin, cookies stay first-party. Leave
`COOKIE_DOMAIN` empty unless you serve the API directly to browsers from a sibling subdomain.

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
EXPO_PUBLIC_API_URL=https://api.rshub.in npx eas-cli@latest build --platform android --profile production
EXPO_PUBLIC_API_URL=https://api.rshub.in npx eas-cli@latest build --platform ios --profile production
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
- Uptime: probe `/health`.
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
