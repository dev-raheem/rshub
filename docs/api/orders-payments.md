# Checkout, Orders, Payments, Refunds & Returns API

Modules: `CheckoutModule`, `OrdersModule`, `PaymentsModule`, `ReturnsModule` (`apps/api/src/modules/{checkout,orders,payments,returns}`).

All paths are under `/api/v1`. All money is **integer paise**. Dates are ISO-8601 strings. Every endpoint needs a
session (cookie + CSRF for web, `Authorization: Bearer` for mobile) unless marked **Public**. Shared types
(`CheckoutQuote`, `PlaceOrderResponse`, `OrderDetail`, `OrderSummary`, `ReturnRequestView`, `Paginated<T>`) are in
`packages/shared/src/types.ts`; request schemas are in `packages/shared/src/validation.ts`.

Errors use the standard envelope `{ statusCode, code, message, details? }`. Clients branch on `code`.
Validation failures are `400 VALIDATION_FAILED`. Other users' orders, returns and items always return **404**.

The server never trusts the client for prices, stock, coupon eligibility or payment success. Totals are
recomputed on every quote and order. Payment success is accepted only from Razorpay itself, through a
signature check plus an API re-check, or through a signed webhook.

---

## Customer flow at a glance

```
POST /checkout/quote                    → show totals, COD/online availability
POST /orders  (Idempotency-Key)         → COD: order CONFIRMED, payment null
                                          RAZORPAY: order PENDING_PAYMENT + payment{...} → open Razorpay Checkout
Razorpay Checkout handler →  POST /payments/razorpay/verify  → { status: 'CONFIRMED' | 'REFUND_INITIATED', order }
Payment failed / dismissed / payment null → POST /orders/:id/pay (retry until order.expiresAt)
```

Unpaid online orders expire `LIMITS.paymentTimeoutMinutes` (30) after placement. The expiry job then cancels
them, releases their stock and returns the coupon.

---

## Checkout

### POST /checkout/quote
Auth: customer. Body (`checkoutQuoteSchema`):

| field | type | notes |
|---|---|---|
| `addressId` | string? | Must belong to the caller (404 otherwise). If omitted, the default (or most recent) address is used for the GST/delivery state. |
| `paymentMethod` | `'RAZORPAY' \| 'COD'`? | `COD` adds the COD fee when one applies. |
| `couponCode` | string \| null? | If omitted, the coupon saved on the cart is used. Pass `null` to quote without a coupon. |

Response `200` → `CheckoutQuote`:
- `summary`: a `PriceSummary` (items, discounts, coupon, shipping, COD fee, tax included, total).
- `coupon`: `{ code, applied, discountPaise, message }`, or `null` when no coupon is involved. An invalid coupon gives
  `applied: false` with a customer-friendly `message`. It does not cause an error.
- `codAllowed` and `codUnavailableReason`.
- `razorpayEnabled`: Razorpay credentials are configured **and** the admin setting `payment.razorpayEnabled` is on.
- `deliveryEstimate`: a label such as `"Delivery by Tue, 30 Dec"`.
- `warnings`: unavailable or reduced cart lines.

Errors: `400 CART_EMPTY` and `404 NOT_FOUND` (address).

### POST /orders — place order
Auth: customer. **Header `Idempotency-Key` is required**: 8–100 visible ASCII characters. Generate a fresh one (a UUID)
for each checkout attempt and reuse it for retries of the same attempt.

Body (`placeOrderSchema`):

| field | type | notes |
|---|---|---|
| `addressId` | string | Required. Must be the caller's own address. |
| `paymentMethod` | `'RAZORPAY' \| 'COD'` | |
| `couponCode` | string \| null? | If omitted, the cart's coupon is used. |
| `expectedTotalPaise` | int? | The total the customer saw. If it differs from the server total, the order is refused (409 `PRICE_CHANGED`). |
| `notes` | string? | Up to 500 characters, for the delivery partner. |

The whole cart is ordered. Purchased lines (and the cart coupon) are removed from the cart. The server creates one
package (`Shipment`) per seller.

Responses:
- `201` → `PlaceOrderResponse` for a newly created order.
- `200` with header `Idempotent-Replayed: true` → the **same** `PlaceOrderResponse` when the key was already used.
  This also happens when concurrent requests race with the same key: exactly one order is created.

`PlaceOrderResponse`:
- **COD**: `order.status = 'CONFIRMED'`, `order.paymentStatus = 'PENDING'`, `payment: null`.
- **RAZORPAY**: `order.status = 'PENDING_PAYMENT'`, `order.expiresAt` is set, and
  `payment = { provider: 'RAZORPAY', keyId, razorpayOrderId, amountPaise, currency: 'INR', name: 'RSHUB', description: 'Order RS…', prefill: { name, email, contact } }`.
  Pass these straight to Razorpay Checkout as `key`, `order_id`, `amount`, `currency`, `name`, `description` and `prefill`.
  `keyId` is the public key only. If the order was created but Razorpay could not be reached, `payment` is `null`:
  call `POST /orders/:id/pay`.

Order numbers are `RS` + `YYMMDD` (IST day) + a daily sequence zero-padded to 5 digits + 1 Luhn check digit, for example `RS261225000017`.

Errors:

| status | code | when / details |
|---|---|---|
| 400 | `IDEMPOTENCY_KEY_INVALID` | Header missing or malformed |
| 400 | `CART_EMPTY` | |
| 404 | `NOT_FOUND` | Address isn't the caller's |
| 409 | `OUT_OF_STOCK` | `details.lines: [{ variantId, title, requestedQty, availableQty }]`. A line is unavailable or its quantity can't be fully met. Nothing is reserved. |
| 409 | `CART_CHANGED` | The cart lines were consumed or removed by a concurrent request while this one was placing the order (for example a double submit with a new Idempotency-Key). No second order is created; reload the cart and the orders list. |
| 409 | `PRICE_CHANGED` | `details: { expectedTotalPaise, totalPaise, summary, coupon, warnings }`. Show the new total and ask the customer to confirm. |
| 422 | `COUPON_INVALID` | `details.reason` is one of `INACTIVE`, `NOT_STARTED`, `EXPIRED`, `USAGE_LIMIT_REACHED`, `USER_LIMIT_REACHED`, `FIRST_ORDER_ONLY`, `NOT_APPLICABLE` or `MIN_ORDER_NOT_MET` (absent for an unknown code). The usage limit is enforced atomically. |
| 422 | `COD_UNAVAILABLE` | COD chosen but not allowed (product, amount or setting) |
| 422 | `PAYMENT_METHOD_UNAVAILABLE` | RAZORPAY chosen while online payments are switched off, or the total is below ₹1 |
| 503 | `INTEGRATION_NOT_CONFIGURED` | RAZORPAY chosen but Razorpay credentials are missing |

---

## Payments (Razorpay)

### POST /orders/:id/pay
Auth: customer (owner). No body. This (re)opens Razorpay Checkout for an unpaid order. The existing Razorpay order is
reused; one is created only if none exists yet.

Response `200` → `PlaceOrderResponse` with `payment` filled in.

Errors: `404` for an order that isn't yours; `409 ORDER_NOT_PAYABLE` (COD order, already paid, or cancelled);
`409 ORDER_EXPIRED` (past `expiresAt`); `422 PAYMENT_METHOD_UNAVAILABLE`; `502 PAYMENT_GATEWAY_ERROR` (Razorpay error or
timeout, so retry); `503 INTEGRATION_NOT_CONFIGURED`.

### POST /payments/razorpay/verify
Auth: customer (owner of the order). Call it from the Razorpay Checkout `handler` callback.

Body (`razorpayVerifySchema`): `{ razorpayOrderId, razorpayPaymentId, razorpaySignature }`. These are Razorpay's
`razorpay_order_id`, `razorpay_payment_id` and `razorpay_signature`.

The server:
1. Checks `HMAC_SHA256(order_id|payment_id, key_secret)` with a timing-safe compare.
2. Fetches the payment from Razorpay and requires a matching `order_id`, amount equal to the order total, and `INR`.
   An `authorized` payment is captured.
3. Confirms the order idempotently. A Razorpay payment id can be applied only once, ever.

Response `200`:
```ts
interface PaymentVerifyResponse {
  status: 'CONFIRMED' | 'REFUND_INITIATED';
  message: string;          // show to the customer
  order: OrderDetail;
}
```
`REFUND_INITIATED` means the payment arrived after the order had expired or been cancelled, or was a second payment for
an already-paid order. It is refunded automatically. Replaying a successful verify returns `CONFIRMED` again with no
side effects.

Errors:
- `400 PAYMENT_VERIFICATION_FAILED`: bad signature, payment/order mismatch, wrong amount or currency.
- `404`: not your order.
- `409 PAYMENT_ALREADY_USED`: the payment id is already attached to another order.
- `422 PAYMENT_FAILED`: the payment failed or is not complete yet. Offer a retry with `/orders/:id/pay`.
- `502 PAYMENT_GATEWAY_ERROR`.

Even if the app never calls verify (it was closed, for example), the webhook and the expiry job confirm the order from
Razorpay's side.

### POST /webhooks/razorpay — **Public**, no CSRF (server-to-server)
Configure this in the Razorpay dashboard with secret `RAZORPAY_WEBHOOK_SECRET`. Events to enable: `payment.authorized`,
`payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`.

- `X-Razorpay-Signature` must equal `HMAC_SHA256(rawBody, webhook_secret)`, otherwise `400 INVALID_SIGNATURE`.
- Deliveries are deduplicated on `X-Razorpay-Event-Id`, or on a SHA-256 of the body when that header is absent. They are
  recorded in `WebhookEvent`.
- Response `200 { status }`, where `status` is `PROCESSED | IGNORED | FAILED | DUPLICATE`. Unknown events are `IGNORED`. A
  business rejection, such as an amount mismatch, is `FAILED` and is recorded, and admins are notified. Unexpected or
  transient errors return `503`, so Razorpay redelivers.

| event | effect |
|---|---|
| `payment.authorized` | capture, then as `payment.captured` |
| `payment.captured`, `order.paid` | confirm the order (idempotent with verify); late or duplicate payments are refunded automatically |
| `payment.failed` | Payment `FAILED` + `failureReason`; items `PENDING_PAYMENT → PAYMENT_FAILED`; order `paymentStatus: FAILED`; customer notified and can retry until `expiresAt` |
| `refund.processed` | Refund `PROCESSED`; for returns the item and return go `REFUND_INITIATED → REFUNDED` |
| `refund.failed` | Refund `FAILED`; finance notified (retry from admin) |

### Expiry job (internal)
Runs every minute under a Postgres advisory lock. It handles `RAZORPAY` orders in `PENDING_PAYMENT` or `PAYMENT_FAILED`
whose `expiresAt` has passed:
- It first asks Razorpay for the order's payments. If one was captured or authorized, the order is confirmed instead.
- Otherwise every item is cancelled (actor SYSTEM, note "Payment not completed"), stock is released
  (`ORDER_EXPIRED`), the coupon redemption is undone, and the payment becomes `FAILED`.

---

## Customer orders

### GET /orders
Auth: customer. Query: `page`, `pageSize` (standard pagination) and `status?` (any `OrderStatus`, the aggregate order
status). Response → `Paginated<OrderSummary>`, newest first.

### GET /orders/:id
Auth: customer (owner; otherwise 404). Response → `OrderDetail`:
- `items[]`: `OrderItemView`.
  - `canCancel`: the item status is customer-cancellable (before it ships).
  - `canReturn`: `DELIVERED`, returnable, within `returnWindowEndsAt`, and no open return.
  - `canReview`: `DELIVERED` and the customer has no review for that product yet.
  - `returnRequest`: the latest return `{ id, status, reason }`, or `null`.
- `shipments[]`: `ShipmentView`, one per seller package. `events` are oldest-first (newest last). `invoiceAvailable` is
  true once a GST invoice exists for the package.
- `refunds[]`: `RefundView`, newest first.
- `summary`: snapshot totals from order time. `canCancel` is true when at least one item can be cancelled.
- `expiresAt`: the payment deadline for unpaid online orders, otherwise `null`.

### POST /orders/:id/cancel
Auth: customer (owner). Body (`cancelOrderSchema`): `{ reason: string (3–300), itemIds?: string[] }`. Omit `itemIds` to
cancel every cancellable item.

- Only customer-cancellable statuses can be cancelled (`PENDING_PAYMENT`, `PAYMENT_FAILED`, `CONFIRMED`, `PROCESSING`,
  `PACKED`; see `isCustomerCancellable`).
- An unpaid online order can only be cancelled in full.
- Stock is released (`ORDER_CANCELLED`). If the whole order is cancelled and nothing was paid, the coupon redemption is
  undone and the payment is voided.
- Prepaid (captured) orders are refunded automatically to the original payment method. The refund covers the net amount
  of the cancelled items, plus shipping and the COD fee when the whole order is cancelled. It is never more than was
  captured, and it is never issued twice for the same cancellation.
- COD: nothing is refunded, because nothing was paid.

Response `200` → the updated `OrderDetail`, with the new refund in `refunds[]` for prepaid orders.

Errors: `404` (order or an item id isn't yours); `409 NOT_CANCELLABLE` with `details.itemIds` (items already
shipped, delivered or cancelled); `422 NOT_CANCELLABLE` (partial cancel of an unpaid online order).

---

## Returns (customer)

### POST /returns
Auth: customer. Body (`returnRequestSchema`): `{ orderItemId, reason: ReturnReason, comment?, images?: string[] (≤5 uploaded image URLs), quantity? }`.
`quantity` defaults to the item quantity and can't exceed it.

Rules: the item belongs to the caller (else 404), is `DELIVERED`, is returnable, `now ≤ returnWindowEndsAt`, and has no
open return. `refundAmountPaise = floor(item.netPaise × quantity / item.quantity)`. The item moves to `RETURN_REQUESTED`.

Response `201` → `ReturnRequestView`.

Errors: `404`; `400 VALIDATION_FAILED` (quantity too high); `409 RETURN_EXISTS`; `422 NOT_RETURNABLE` (not delivered,
not returnable, or the window has closed).

### GET /returns
Query: pagination and `status?` (`ReturnStatus`). Response → `Paginated<ReturnRequestView>` with the caller's own returns only.

### GET /returns/:id
Response → `ReturnRequestView`; 404 if it isn't yours.

### POST /returns/:id/cancel
Withdraws the request while it is `REQUESTED`: return `CANCELLED`, item back to `DELIVERED`. Response → `ReturnRequestView`.
Errors: `404`; `409 RETURN_INVALID_STATE` (already approved or decided).

Return status lifecycle: `REQUESTED → APPROVED → PICKED_UP → RECEIVED → REFUND_INITIATED → REFUNDED`. A request can also
go `REQUESTED → REJECTED` or `REQUESTED → CANCELLED`. `PICKED_UP` is optional: `receive` is accepted from `APPROVED` too.

---

## Returns (seller panel)

Auth: `@RequireSeller()` (an approved seller account). Only returns for the caller's own items are visible; others are 404.

| method | path | body | effect |
|---|---|---|---|
| GET | `/seller/returns` | query: pagination, `status?` | `Paginated<ManagedReturnView>` |
| GET | `/seller/returns/:id` | | `ManagedReturnView` |
| POST | `/seller/returns/:id/approve` | | `REQUESTED → APPROVED`; item `RETURN_APPROVED` |
| POST | `/seller/returns/:id/reject` | `{ reason: string (3–500) }` | `REQUESTED → REJECTED`; item back to `DELIVERED`; customer notified |
| POST | `/seller/returns/:id/picked-up` | `{ awb?: string (3–64) }` | `APPROVED → PICKED_UP` |
| POST | `/seller/returns/:id/receive` | | `APPROVED/PICKED_UP → RECEIVED`; item `RETURNED`; stock +quantity (`RETURN`); refund starts (see below) |

All actions return `200` → `ManagedReturnView` and are audit-logged (`return.approve`, `return.reject`,
`return.picked_up`, `return.receive`). An invalid transition returns `409 RETURN_INVALID_STATE` with `details.status`.

Refund on receipt:
- **Prepaid (RAZORPAY)**: a Razorpay refund for `refundAmountPaise` (capped at the refundable balance). Item and return go
  to `REFUND_INITIATED`, then to `REFUNDED` on the `refund.processed` webhook.
- **COD**: a `MANUAL` refund in `PENDING`. Item and return go to `REFUND_INITIATED`. Finance pays it by bank or UPI
  transfer and calls `mark-processed`, which moves them to `REFUNDED`.

```ts
interface ManagedReturnView extends ReturnRequestView {
  variantTitle: string | null;
  sku: string;
  images: string[];
  paymentMethod: 'RAZORPAY' | 'COD';
  customer: { id: string; name: string };
  seller: { id: string; storeName: string };
  itemStatus: OrderStatus;
  pickupAwb: string | null;
  resolutionNote: string | null;   // rejection reason / withdrawal note
  approvedAt: string | null;
  receivedAt: string | null;
  refund: { id: string; amountPaise: number; status: 'PENDING' | 'PROCESSED' | 'FAILED'; method: 'RAZORPAY' | 'MANUAL'; processedAt: string | null } | null;
}
```

## Returns (admin)
Permission: `returns.manage`. These are the same actions as the seller panel, across all sellers (overrides), with the
same responses, errors and audit actions.

| method | path |
|---|---|
| GET | `/admin/returns` (query: pagination, `status?`, `sellerId?`, `orderId?`, `orderNumber?`) |
| GET | `/admin/returns/:id` |
| POST | `/admin/returns/:id/approve` · `/reject` `{ reason }` · `/picked-up` `{ awb? }` · `/receive` |

Calling `receive` again on a return stuck in `RECEIVED` (because the refund could not be started) only retries the refund.

---

## Refunds (admin / finance)
Permission: `refunds.manage`. All mutations are audit-logged (`refund.create`, `refund.mark_processed`, `refund.retry`).

```ts
interface AdminRefundView {
  id: string; orderId: string; orderNumber: string;
  customer: { id: string; name: string };
  paymentId: string | null; orderItemId: string | null; returnRequestId: string | null;
  amountPaise: number;
  status: 'PENDING' | 'PROCESSED' | 'FAILED';
  method: 'RAZORPAY' | 'MANUAL';          // MANUAL = bank/UPI transfer (COD)
  providerRefundId: string | null;        // Razorpay rfnd_…
  reason: string | null; failureReason: string | null;
  reference: string | null;               // UTR/UPI ref for MANUAL refunds
  initiatedById: string | null;           // admin who created it; null = automatic
  createdAt: string; updatedAt: string; processedAt: string | null;
}
```

| method | path | body / query | notes |
|---|---|---|---|
| GET | `/admin/refunds` | query: pagination, `status?`, `method?`, `orderId?`, `orderNumber?` | `Paginated<AdminRefundView>`, newest first |
| GET | `/admin/refunds/:id` | | `AdminRefundView` |
| POST | `/admin/orders/:id/refund` | `{ amountPaise: int ≥ 100, reason: string (3–300), orderItemId? }` | Goodwill or adjustment refund. `201`. Prepaid: Razorpay refund on the captured payment. COD: `MANUAL` refund, only up to what was collected (delivered items + shipping + COD fee). Capped by the refundable balance, and by the item's net amount minus earlier refunds when `orderItemId` is given. A cancelled item can't be refunded item-wise (its cancellation refund covers it; retry that one if it failed). |
| POST | `/admin/refunds/:id/mark-processed` | `{ reference: string (3–100) }` | `MANUAL` refunds only. `200`. Completes linked returns (item → `REFUNDED`). |
| POST | `/admin/refunds/:id/retry` | | `FAILED` Razorpay refunds only. `200`. Rechecks the balance and adopts an existing Razorpay refund instead of creating a second one. |

Errors: `404`; `409 REFUND_NOT_ALLOWED` (no captured payment, nothing collected on COD, wrong method or status);
`422 REFUND_LIMIT_EXCEEDED` with `details.maxRefundablePaise`.

Order `paymentStatus` follows refunds: `CAPTURED → PARTIALLY_REFUNDED → REFUNDED`. Pending and processed refunds count;
failed ones don't.

---

## Notifications sent (in-app, via OrderStateService and NotificationsService)
- Order confirmed, cancelled, return status changes and refund status changes go to the customer.
- New orders go to sellers.
- Payment failed (with a retry hint) and refund initiated or processed go to the customer.
- Payment amount mismatch, failed refunds and refunds that could not be started go to admins with `refunds.manage`.

## Domain events
- **Emitted:** `order.items_cancelled` (customer cancel, expiry) and `return.received`.
- **Consumed:** `order.items_cancelled` from any module (refunds, plus voiding unpaid orders) and `shipment.delivered`
  (marks a COD payment collected once every active item is delivered).
