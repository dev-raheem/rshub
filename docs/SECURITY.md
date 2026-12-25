# RSHUB security model

## Authentication and sessions

- **Passwords** are hashed with argon2id (19 MiB, t=2, p=1). Logins for unknown accounts run a dummy
  hash so response timing doesn't reveal which accounts exist. An account locks for 15 minutes
  after 5 failed attempts.
- **Sessions** use opaque 256-bit random tokens. The database stores only `SHA-256(token)`, Redis
  caches lookups for 5 minutes, and revocation deletes both. Sessions last 30 days; users can list
  and revoke them (`/account/security`). A password reset revokes every session, and a password
  change revokes every session except the current one.
- **Web:** the `rshub_sid` cookie is `HttpOnly`, `Secure` in production and `SameSite=Lax`, and is
  first-party because the Next.js `/api/v1` rewrite makes API calls same-origin.
- **Mobile:** `X-Client: mobile` makes the API return the token, which the app keeps in
  `expo-secure-store` and sends as `Authorization: Bearer`.
- **OTP:** 6 digits, stored as an HMAC with `APP_SECRET`, valid for 5 minutes, single use and limited
  to 5 attempts. Requests have a 30 s per-number cooldown and a limit of 5 per hour. A new account
  created by OTP must supply a name.
- **Email verification and password reset tokens** are random 256-bit values stored hashed,
  single use and time-limited (24 h and 30 min). The forgot-password endpoint never reveals whether
  an account exists.

## CSRF

There is a double-submit check: `rshub_csrf` (a readable cookie) must match the `X-CSRF-Token`
header on every state-changing request that authenticates by cookie. Bearer (mobile) requests are
exempt. `SameSite=Lax` provides defence in depth. Server-to-server webhooks use `@SkipCsrf` and
signature verification instead.

## Authorization

- **Secure by default:** a global `AuthGuard` requires a session on every route unless it is marked
  `@Public()`.
- **RBAC:** permissions are seeded from `packages/shared/src/permissions.ts`; system roles cover
  Super Admin, Admin, Catalog Manager, Support and Finance, and admins can create custom roles.
  `@RequirePermissions()` is enforced server-side; the UI only hides controls.
- **Ownership:** customer queries are scoped by `userId` and seller queries by `sellerId`. Another
  user's resource returns 404, not 403, so the response doesn't reveal that it exists.
- **Guard rails:** only a Super Admin can grant Super Admin. Admins can't change their own roles, the
  last Super Admin can't be removed, and payouts follow maker–checker (the approver must differ
  from the creator).
- **The AI admin assistant** is read-only. It can only *propose* actions; an admin who also holds the
  underlying permission must confirm each one, and the confirmation is audit-logged.

## Input handling

- **Validation:** every body, query and param is validated with zod (shared schemas) through NestJS
  12's `StandardSchemaValidationPipe`. Unknown and invalid input gets a 400 `VALIDATION_FAILED` with
  field details. JSON bodies are limited to 1 MB.
- **SQL injection:** Prisma parameterises every query, and raw SQL uses tagged templates
  (`$queryRaw`, `Prisma.sql`).
- **XSS:** React escapes output by default. User content is never rendered as HTML. JSON-LD is
  serialised with `<` escaped. The web app sends a CSP (`default-src 'self'`, with scripts allowed only
  from self and `checkout.razorpay.com`, `frame-ancestors 'none'`).
- **Uploads:** at most 5 MB. The file type is detected from magic bytes, never from the extension or
  mimetype. Images are re-encoded to WebP with sharp, which strips EXIF/GPS and embedded payloads and
  caps pixel count against decompression bombs. KYC files go to **private** storage and are served
  only through short-lived signed URLs; local-driver signatures are HMACs checked in constant time,
  and keys are checked against path traversal.

## Money, stock and payments integrity

- **Server is the price authority:** the server reprices every cart, quote and order with the shared
  engine, and the client's `expectedTotalPaise` only triggers a 409 `PRICE_CHANGED`.
- **No overselling:** stock is decremented with conditional row updates in the order transaction,
  and the database enforces `CHECK (stock >= 0)`.
- **No duplicate orders:** the `Idempotency-Key` header is backed by a unique
  `(userId, idempotencyKey)` constraint.
- **No duplicate payments:**
  - `Payment.providerPaymentId` is unique.
  - Razorpay signatures are verified with HMAC-SHA256 and compared in constant time.
  - The server then fetches the payment from Razorpay to confirm the amount and status.
  - Webhooks are verified over the raw body and deduplicated by
    `WebhookEvent(provider, eventId)`, which is unique.
- **Refunds are capped** at captured minus already-refunded, under a row lock.
- **No card data** is ever stored.

## Infrastructure

- **Headers and CORS:** Helmet sets the security headers and `x-powered-by` is disabled. CORS
  allows only the configured origins.
- **Rate limiting:** limits are backed by Redis, so they hold across instances. The default is
  300 requests/min/IP; auth and OTP are limited to 10/min, uploads to 30/min, and AI has its own
  limits.
- **Secrets:** only server environment variables hold secrets. The web app exposes nothing but
  `NEXT_PUBLIC_SITE_URL`, and the Razorpay key *id* comes from the API at runtime. `.env` is
  git-ignored.
- **Audit log:** an append-only `AuditLog` covers every admin and seller change and security events.
  It records actor, action, entity, before/after (with secrets redacted), IP, user agent and request
  id.
- **Error monitoring:** optional Sentry via `SENTRY_DSN`. 5xx responses hide internals and carry a
  `requestId` for log correlation.
- **Backups:** see [DEPLOYMENT.md](DEPLOYMENT.md#backups--disaster-recovery).

## Reporting vulnerabilities

Email security@rshub.in with details and steps to reproduce. Do not open public issues for security bugs.
