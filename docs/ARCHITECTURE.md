# RSHUB architecture

```
┌──────────────────────┐   ┌──────────────────────┐   ┌───────────────────────────┐
│  apps/web (Next 16)  │   │ apps/mobile (Expo 58)│   │  Admin & Seller panels    │
│  storefront, SEO SSR │   │ RSHUB Shopping       │   │  (/admin, /seller in web) │
└──────────┬───────────┘   └──────────┬───────────┘   └────────────┬──────────────┘
           │ same-origin /api/v1 rewrite│ Bearer token (X-Client: mobile)   │
           └────────────────────────────┼───────────────────────────────────┘
                                        ▼
                       ┌───────────────────────────────────┐
                       │ apps/api — NestJS 12 (ESM) REST    │
                       │ guards: throttle → auth → CSRF →   │
                       │ RBAC/seller · zod validation       │
                       └──┬──────────┬──────────┬───────────┘
                          │          │          │
                  PostgreSQL 16   Redis 7    S3 / R2 (public + private)
                  (Prisma 7)     (cache,    
                                  limits)   External: Razorpay · Shiprocket · MSG91 · SMTP · FCM · Anthropic
```

## Monorepo

| Path | What it is |
|---|---|
| `packages/shared` | The **contract**: API response types, zod request schemas, the GST/coupon/shipping pricing engine, the order state machine, commission/settlement maths, RBAC permission catalogue, Indian states and brand tokens. Every app imports it, so the server and clients can never disagree on maths or validation. |
| `apps/api` | NestJS 12 + Prisma 7 + PostgreSQL + Redis. REST under `/api/v1`, Swagger at `/api/docs` outside production. |
| `apps/web` | Next.js 16.5 (App Router, Cache Components). Storefront plus the RSHUB Admin and RSHUB Seller panels. |
| `apps/mobile` | Expo SDK 58 + expo-router. The RSHUB Shopping app for Android and iOS. |

## Backend design

- **Global core** (`src/common`): config (zod-validated env), Prisma, Redis, crypto (AES-256-GCM,
  hashing), audit, settings, storage (local disk or S3 driver), messaging (SMTP, MSG91, FCM),
  sessions, guards, the request context (AsyncLocalStorage: request id, IP, actor) and domain events.
- **Core domain services** that every module must use:
  - `InventoryService`: the only code that changes stock; atomic, logged.
  - `PricingContextService`: live catalog data plus the shared pricing engine, used by the cart,
    quotes and orders.
  - `OrderStateService`: the only code that changes order, shipment or item status. It validates the
    shared state machine per actor (customer, seller, admin, courier, system), keeps aggregates and
    tracking events consistent, applies commission side effects, and sends notifications after
    commit.
  - `CommissionSnapshotService`: freezes commission and settlement figures when an order is confirmed.
  - `NotificationsService`: in-app, push and email.
- **Feature modules** (`src/modules/*`): catalog and search, cart, wishlist, coupons, checkout,
  orders, payments (Razorpay and COD), refunds, returns, fulfilment (shipping providers, seller and
  admin order operations), invoices, sellers (KYC), commissions, payouts, admin (analytics, staff,
  settings, audit), CMS (home and banners), reviews, support, AI, and recommendations.
- **Order lifecycle:** one order is split into one shipment per seller. Every item, shipment and
  order uses the same status enum; the order's status is derived from its items. COD orders are
  confirmed when placed. Online orders stay `PENDING_PAYMENT` with reserved stock until Razorpay
  verification or a webhook confirms them, or until expiry after 30 minutes releases the stock and
  coupon.
- **Money:** integer paise everywhere, with tax-inclusive prices. GST is split CGST+SGST for
  intra-state sales and IGST for inter-state sales; HSN is stored per line; a GST tax invoice is
  issued per seller shipment.
- **Search:** a PostgreSQL full-text `tsvector`, kept current by a trigger and weighted by title,
  brand, keywords and description (with a `simple` and an `english` configuration). A GIN index
  backs it, with `pg_trgm` similarity for typos and "did you mean". Facets come from aggregate queries.
- **Consistency:** multi-row invariants run in transactions. Idempotency and exactly-once behaviour
  rely on unique constraints (`Order(userId, idempotencyKey)`, `Payment.providerPaymentId`,
  `WebhookEvent(provider, eventId)`) and on conditional updates (stock, coupon usage, payout claims).
- **Jobs:** `@nestjs/schedule` crons, each holding a Postgres advisory lock so they are safe with
  multiple replicas.

## Web design

- Server Components render SEO pages (home, category, product, brand and store) from cached public
  API data (`'use cache'` + `cacheLife` + `cacheTag`). Personalised parts (recommendations, recently
  viewed, cart, account) are client components using react-query.
- The browser never calls the API cross-origin. `next.config.ts` rewrites `/api/v1/*` and `/media/*`
  to the API, so the session cookie is first-party and CSRF uses a double-submit cookie.
- One design system serves all three surfaces: Tailwind v4 tokens mirroring
  `packages/shared/src/brand.ts`, Radix primitives for accessibility, and a shared `ProductCard`.

## Mobile design

- The same REST API, authenticated with a Bearer session token stored in `expo-secure-store`.
- Razorpay Checkout runs in a WebView. The app sends the result to `/payments/razorpay/verify` with
  its own token; the app never trusts the client for payment success.
- Push notifications: the device push token is registered with `/notifications/devices` and the API
  delivers through FCM.

## Testing strategy

- `packages/shared`: unit tests for the pricing, GST, coupon, commission and state-machine maths.
- `apps/api`: Vitest unit tests, plus e2e suites against real PostgreSQL and Redis through
  `createTestApp({ features })`. External providers are stubbed, and Razorpay signatures are
  computed with test secrets.
- `apps/web`: type-checked and linted with a production `next build`. Vitest covers pure logic, and
  Playwright smoke tests cover the critical journeys.
- `apps/mobile`: type-check, lint, `expo export` for both platforms, and an emulator smoke test.
