# RSHUB backend conventions (apps/api)

Read this before writing backend code. These rules keep the codebase consistent and make it safe for
several people or agents to work on different modules at the same time.

## Stack facts (verified on the installed versions)

- **NestJS 12** is **ESM only**. Every relative import ends in `.js` (for example
  `import { X } from './x.service.js'`). `__dirname` doesn't exist; use `import.meta.dirname`.
- **Prisma 7.10.1** uses the `prisma-client` generator. Import from
  `src/generated/prisma/client.js`, through `PrismaService` / `Tx` / `Prisma` in
  `src/common/prisma/prisma.service.ts`. Don't run `prisma generate` or migrations without
  coordinating, because the schema is shared.
- **Validation** uses zod 4 with NestJS 12's native Standard Schema support:
  `@Body({ schema: mySchema }) body: MyType`, `@Query({ schema })`, `@Param('id', { schema })`.
  A global `StandardSchemaValidationPipe` returns the parsed and transformed value. Reuse schemas
  from `@rshub/shared` (`packages/shared/src/validation.ts`) where they exist. Module-specific
  schemas live in your module.
- **Tests** run on Vitest (`vi.fn()`, not `jest.fn()`). Decorator metadata works.
- **Money** is integer **paise** everywhere (`pricePaise`) and **rates** are basis points
  (`gstRateBps`, where 1800 means 18%). Never use floats for money.

## Layout

```
src/common/     shared infrastructure (global; inject anywhere — don't modify without coordinating)
  auth/         AuthGuard, CsrfGuard, PermissionsGuard, decorators, SessionService, UserContextService
  errors/       AppException + ErrorCode, AllExceptionsFilter
  http/         RequestContext (ALS), pagination helpers
  prisma/ redis/ crypto/ audit/ settings/ storage/ messaging/(mail, sms, push, email-template)
src/modules/    feature modules — ONE OWNER PER FOLDER
  feature-modules.ts   registry (already lists every module — no need to edit)
```

## Auth and authorization

All routes are **secure by default**: they require a session unless you add `@Public()`.

| Decorator | Effect |
|---|---|
| `@Public()` | No session required. A session is still resolved if present (`@OptionalUser()`). |
| `@CurrentUser() user: AuthUser` | The signed-in user (401 if absent). |
| `@OptionalUser() user: AuthUser \| null` | Personalisation on public routes. |
| `@RequirePermissions('orders.manage', …)` | Admin RBAC. Permission keys are in `packages/shared/src/permissions.ts`. |
| `@RequireSeller()` / `@RequireSeller({ allowUnapproved: true })` | Caller must own a seller account. It must be APPROVED unless `allowUnapproved`. |
| `@CurrentSellerId() sellerId: string` | The caller's seller id (use with `@RequireSeller`). |
| `@SkipCsrf()` | Only for server-to-server webhooks, which should also be `@Public()`. |

**Ownership rule.** A seller endpoint must always scope queries by `sellerId`, and a customer endpoint
by `userId`. When a resource belongs to someone else, return **404** rather than 403, so the endpoint
doesn't reveal which resources exist.

## Errors

Throw `AppException` from `src/common/errors/app-exception.ts`. The helpers are `notFound`, `conflict`,
`badRequest`, `forbidden`, `unprocessable`, `tooMany` and `notConfigured`. Each takes an `ErrorCode`;
add new codes to your module or reuse existing ones. Clients branch on `code`, never on `message`.
Messages are customer-friendly English.

Prisma unique violations (P2002) map to 409 automatically. Shared `InvalidTransitionError` maps to
409 `INVALID_STATUS_TRANSITION`.

## Route conventions

Every path is prefixed `/api/v1` automatically.

- Public and customer routes: `/products`, `/categories`, `/cart`, `/orders`, …
- Seller panel: `/seller/...`, with `@RequireSeller()` on the controller.
- Admin panel: `/admin/...`, with `@RequirePermissions(...)` on each handler.
- Lists return `Paginated<T>` (`paginated()`, `skipTake()` and `pageQuerySchema` from `common/http/pagination.ts`).
- Response shapes for public and customer endpoints **must match `packages/shared/src/types.ts`**
  (ProductCard, ProductDetail, CartView, OrderDetail, …). Web and mobile are built against those types.
  If you need a new shape, define its interface in **your module** (for example `seller-dto.ts`) and
  document it in `docs/api/<area>.md`. Don't edit `packages/shared` without coordinating.
- Dates are ISO strings in responses.

## Core services you MUST use (don't reimplement them)

| Need | Use |
|---|---|
| Any stock change | `InventoryService` (`modules/inventory`): `reserve(tx, lines, refId)`, `release(tx, lines, reason, refId)`, `adjust(variantId, {mode,value}, actorId)`. Never write to `Inventory.stock` directly. |
| Cart, quote or order pricing | `PricingContextService.price(lines, { userId, couponCode, deliveryStateCode, paymentMethod })` (`modules/pricing`). It loads live variants, filters unavailable items and applies the shared GST/coupon/shipping engine. |
| Any order, shipment or item status change | `OrderStateService` (`modules/order-state`): `transitionItems(tx, {...})`, `transitionShipment(tx, {...})`, `confirmOrder(tx, orderId)`. Call it **inside** `prisma.$transaction`, then **after commit** call `orderState.publish(change)` for notifications. It enforces the shared state machine per actor, updates aggregates, writes tracking events and handles commission side effects. |
| Rendering products | `modules/catalog/product-card.ts`: `publicProductWhere`, `productCardSelect`, `toProductCard(row, { freeShippingThresholdPaise })`, `recomputeProductDenorm(tx, productId)`. |
| Notifications | `NotificationsService.notify(userId, { type, title, body, data, email? })`, `notifySeller`, `notifyAdmins(permission, …)`. |
| Audit trail | `AuditService.record({ action: 'area.verb', entityType, entityId, before, after }, tx?)`. Required for **every admin and seller mutation**. Pass `tx` to write inside the same transaction. |
| Platform settings | `SettingsService.get('shipping.feePaise')`, `pricingSettings()`; keys are in `DEFAULT_SETTINGS` in `@rshub/shared`. |
| Files | `StorageService` (public or private) and `processImage()` / `detectFileType()`. Uploads already exist: `POST /uploads/images?purpose=…`, and `POST /uploads/kyc` (private). |
| Encryption | `CryptoService.encrypt/decrypt` for PAN and bank numbers; `sha256`, `hmac`, `randomToken`, `safeEqual`. |
| Caching | `RedisService.remember(key, ttl, fn)`, `deleteByPattern('catalog:*')`. |
| Cross-module reactions | `DomainEvents` (`common/events/domain-events.ts`): `emit('order.items_cancelled', …)` after commit; `on(...)` in a provider's `onModuleInit`. Use it instead of importing another workstream's service. The events are `order.items_cancelled`, `shipment.delivered`, `return.received`, `product.changed` and `seller.status_changed`. |
| Email | `MailService.send(to, renderEmail({...}))`. In tests the email lands in `mail.outbox`. |

**Transactions.** Wrap multi-write invariants in `prisma.$transaction(async (tx) => …)`. That covers
stock, payments, payouts, coupon usage and status changes. Prevent double-processing with DB unique
constraints (`Payment.providerPaymentId`, `WebhookEvent(provider,eventId)`,
`Order(userId,idempotencyKey)`), not with in-memory checks.

**Scheduled jobs.** Use `@Cron(...)` from `@nestjs/schedule`. Each job must take
`prisma.withAdvisoryLock('job-name', fn)` so it runs on only one instance. Scheduling is off under
test, so expose the job body as a public method and call it from tests.

## Testing (required for every workstream)

- **Unit tests:** `src/**/*.spec.ts` (pure logic). Run with `npx vitest run src/modules/<area>`.
- **E2E tests:** `test/<area>*.e2e-spec.ts`, against real Postgres and Redis through
  `createTestApp({ features: [YourModule, …] })` from `test/helpers/app.ts`. Load **only** the feature
  modules your tests need, so other in-progress modules can't break your run. Call `t.reset()` in
  `beforeAll`; it truncates every table and re-seeds roles and categories.
- Factories live in `test/helpers/factories.ts`: `createUser`, `loginBearer`, `userClient`,
  `createSeller`, `createProduct`, `createAddress`. HTTP clients live in `test/helpers/clients.ts`:
  BearerClient (mobile style), and CookieClient (web style, CSRF). Put extra fixtures in your own
  `test/helpers/<area>.ts`.
- **Isolation when several workstreams run tests at once:** always run e2e tests with **your own**
  database and Redis DB:
  ```bash
  TEST_DATABASE_URL="postgresql://raheem@localhost:5432/rshub_test_<area>?schema=public" \
  TEST_REDIS_URL="redis://localhost:6379/<N>" \
  npx vitest run --config ./vitest.config.e2e.ts test/<area>
  ```
  The global setup creates the database if needed and applies migrations.
- **Type-check your files:** `npx tsc -p tsconfig.json --noEmit 2>&1 | grep -E "src/modules/<area>|test/<area>"`.
  Errors in other workstreams' folders are not yours to fix.
- External providers (Razorpay, Shiprocket, MSG91, FCM, Anthropic) are **never** called in tests.
  Inject an HTTP or provider abstraction and stub it. Razorpay signatures should be computed with the
  test secret `e2e_razorpay_secret` / `e2e_webhook_secret` (set in `test/setup-env.ts`).

## Documentation

Each workstream writes `docs/api/<area>.md`. List every endpoint with method, path, auth, request
body and response shape, plus important error codes. The frontend teams build from these files and
from `packages/shared/src/types.ts`.
