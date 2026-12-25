# Cart, wishlist and coupons API

Owner: the cart-wishlist-coupons workstream (`CartModule`, `WishlistModule`, `CouponsModule` in `apps/api/src/modules/{cart,wishlist,coupons}`).

Every path below starts with **`/api/v1`**. Money is always an integer number of **paise**, and percentages are **basis points** (1000 = 10%). Dates in responses are ISO-8601 strings.

## Conventions that apply to every endpoint

| Topic       | Rule                                                                                                                                                                                               |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth        | Endpoints are signed-in only unless marked **Public**. Mobile clients send `Authorization: Bearer <token>`; the web app uses the session cookie.                                                   |
| CSRF        | Cookie sessions must send `X-CSRF-Token` on every POST, PATCH and DELETE (otherwise `403 CSRF_FAILED`). Bearer clients don't need it.                                                              |
| Errors      | Every non-2xx body is `ApiErrorBody` (`{ statusCode, code, message, details?, requestId? }`). Branch on `code`, never on `message`. `message` is customer-friendly English and can be shown as is. |
| Validation  | Bad input returns `400 VALIDATION_FAILED` with `details: [{ path, message }]`.                                                                                                                     |
| Not yours   | Another customer's cart line, or another seller's coupon, returns **404 `NOT_FOUND`**, never 403.                                                                                                  |
| Rate limits | 300 requests/min per client by default. `POST /cart/coupon` is limited to 20/min and `POST /cart/preview` to 60/min. Over the limit you get `429 RATE_LIMITED`.                                    |
| Pagination  | List endpoints take `?page=` (≥ 1, default 1) and `?pageSize=` (1–100, default 20) and return `Paginated<T>` (`{ items, page, pageSize, total, totalPages }`).                                     |

---

## Cart

The cart lives on the server and is priced live on every read: prices are never stored. Each response is a full **`CartView`** (`packages/shared/src/types.ts`) built by the shared pricing engine (`priceOrder`), so the numbers always match what checkout will charge. The cart row is created lazily on first use.

### The `CartView` contract

```ts
interface CartView {
  id: string; // cart id ('guest' for POST /cart/preview)
  items: CartLine[]; // newest-added first
  summary: PriceSummary; // covers purchasable lines only
  coupon: { code: string; applied: boolean; discountPaise: number; message: string | null } | null;
  warnings: string[]; // human-readable notices, de-duplicated
}
```

**`items` (`CartLine`)**

| Field                                                                               | Meaning                                                                                                                                   |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                                                                | **Cart line id.** Use it for `PATCH/DELETE /cart/items/:id`. In guest previews it is the `variantId`.                                     |
| `variantId`, `productId`, `slug`, `title`, `variantTitle`, `imageUrl`, `sellerName` | Display data. `variantTitle` is the variant title, or "Color / Size", or `null`.                                                          |
| `quantity`                                                                          | **In-stock lines:** the quantity that will actually be charged, `min(stored qty, stock, 10)`. **Unavailable lines:** the stored quantity. |
| `unitPricePaise`, `unitMrpPaise`                                                    | Live selling price and MRP (MRP is never below the price).                                                                                |
| `lineTotalPaise`                                                                    | `unitPricePaise × quantity`.                                                                                                              |
| `inStock`                                                                           | `false` when the product or variant was deactivated, hidden, deleted or archived, when the seller is not approved, or when stock is 0.    |
| `availableQty`                                                                      | The most the customer can buy now, `min(stock, 10)`. It is `0` for unavailable lines. Use it as the max of the quantity stepper.          |
| `isCodAvailable`                                                                    | Whether this product allows Cash on Delivery.                                                                                             |

- Unavailable lines stay in `items` (with `inStock=false`) so the UI can show "Currently unavailable – remove". They are **excluded** from `summary`.
- Invariant: `sum(lineTotalPaise of items where inStock) === summary.itemsTotalPaise`.
- In guest previews, variants that no longer exist at all, or whose product is not public, are left out of `items`, and a warning is added.

**`summary`** is the shared `PriceSummary`: `itemCount`, `itemsMrpPaise`, `itemsTotalPaise`, `productDiscountPaise`, `couponDiscountPaise`, `shippingPaise`, `codFeePaise` (always 0 in the cart, because no payment method is chosen yet), `taxIncludedPaise`, `totalPaise`, `savingsPaise`, `freeShippingThresholdPaise`, `amountToFreeShippingPaise`. An empty cart has every value at 0, including shipping.

**`coupon`**

- `null` when no coupon is stored on the cart.
- `applied: true`: the discount is in `summary.couponDiscountPaise`. `message` is `"Coupon applied: you save ₹250."` or `"Coupon applied: free delivery on this order."` (for FREE_SHIPPING, `discountPaise` is 0 and `summary.shippingPaise` is 0).
- `applied: false`: a code is stored but no longer qualifies, for example because the cart fell below the minimum or the coupon expired or was deactivated. `discountPaise` is 0 and `message` is the reason, such as `"This coupon has expired."` or `"Add items worth ₹600 more to use this coupon."`. A code that was deleted gives `"Invalid coupon code"`. The code is **kept** so it re-applies automatically once the cart qualifies again. Offer a "Remove" action (`DELETE /cart/coupon`).

**`warnings`** examples:

- `"…" is currently unavailable and was not included in your total.`
- `Only 2 unit(s) of "…" can be ordered right now.`
- `You can buy up to 10 units of "…".` (quantity capped at the per-line maximum)
- `Only 3 unit(s) of "…" are in stock.` (quantity capped at stock when adding or updating)
- `2 item(s) from your previous cart are no longer available and were not added.` (merge)
- `Your cart is full (50 items), so 1 item(s) were not added.` (merge)

Limits (`LIMITS` in `@rshub/shared`): at most **10 units per line** (`maxQtyPerLine`) and at most **50 distinct lines** (`maxCartLines`).

### `GET /cart`

Signed in. Returns `200 CartView`.

### `GET /cart/count`

Signed in. Returns `200 { count: number }`: the sum of stored quantities across all lines (including unavailable ones). Use it for the header badge.

### `POST /cart/items`

Signed in. Adds a variant, or increments the line if it is already in the cart. Returns `200 CartView`.

Body (`cartAddSchema`): `{ variantId: string, quantity?: 1..10 (default 1) }`

- The resulting quantity is capped at `min(10, stock)`. When capping happens, the request still succeeds and `warnings` explains the cap.
- Two simultaneous adds of the same variant never create two lines.

| Status | `code`               | When                                                                                                           |
| ------ | -------------------- | -------------------------------------------------------------------------------------------------------------- |
| 400    | `VALIDATION_FAILED`  | quantity is outside 1–10, or variantId is missing                                                              |
| 404    | `NOT_FOUND`          | the variant is unknown or inactive, or the product is not public (not ACTIVE, deleted, or seller not approved) |
| 409    | `OUT_OF_STOCK`       | stock is 0 (`details: { variantId, available: 0 }`)                                                            |
| 422    | `CART_LIMIT_REACHED` | a new line would exceed 50 lines (incrementing an existing line still works)                                   |

### `PATCH /cart/items/:id`

Signed in. Sets a line's quantity. `:id` is `CartLine.id`. Returns `200 CartView`.

Body (`cartUpdateSchema`): `{ quantity: 1..10 }`. The quantity is capped at stock, with a warning. To remove a line, use DELETE; 0 is not accepted.

| Status | `code`             | When                                                                                                        |
| ------ | ------------------ | ----------------------------------------------------------------------------------------------------------- |
| 404    | `NOT_FOUND`        | the line doesn't exist or belongs to someone else                                                           |
| 409    | `ITEM_UNAVAILABLE` | the product or variant is no longer sold (`details: { variantId }`). The customer can only remove the line. |
| 409    | `OUT_OF_STOCK`     | stock is 0 (`details: { variantId, available: 0 }`)                                                         |

### `DELETE /cart/items/:id`

Signed in. Returns `200 CartView`. Returns `404 NOT_FOUND` if the line doesn't exist (including a second delete) or isn't yours.

### `DELETE /cart`

Signed in. Removes every line **and** the stored coupon. Returns `200 CartView` (empty).

### `POST /cart/merge`

Signed in. Call once, right after login, to merge the guest (localStorage) cart into the account cart, then clear the local cart. It is **not idempotent**: calling it twice adds the quantities twice. Returns `200 CartView`.

Body (`cartMergeSchema`): `{ items: { variantId: string, quantity: 1..10 }[] }` with at most 50 entries. `items: []` is allowed and simply returns the cart.

- Duplicate `variantId`s in the payload are summed.
- Each quantity is added to the existing line, and the total is capped at `min(10, stock)`.
- Unknown, unavailable and out-of-stock variants are skipped, and a warning is added.
- New lines stop at 50; the rest are skipped, with a warning.

### `POST /cart/coupon`

Signed in. Validates a code against the **current cart** and, if it applies, stores it on the cart. Returns `200 CartView` with `coupon.applied = true`. Rate limit: 20/min.

Body (`applyCouponSchema`): `{ code: string }` with 3–32 characters. The code is trimmed and upper-cased, so `" diwali20 "` works.

Failures are `422 COUPON_INVALID`, and nothing is stored. `message` is customer-ready, and `details.reason` says why:

| `details.reason`      | `message`                                                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NOT_FOUND`           | Invalid coupon code                                                                                                                                          |
| `INACTIVE`            | This coupon is not active.                                                                                                                                   |
| `NOT_STARTED`         | This coupon is not valid yet.                                                                                                                                |
| `EXPIRED`             | This coupon has expired.                                                                                                                                     |
| `USAGE_LIMIT_REACHED` | This coupon has reached its usage limit.                                                                                                                     |
| `USER_LIMIT_REACHED`  | You have already used this coupon.                                                                                                                           |
| `FIRST_ORDER_ONLY`    | This coupon is valid on your first order only. (Cancelled, payment-failed and pending-payment orders don't count.)                                           |
| `NOT_APPLICABLE`      | This coupon does not apply to the items in your cart. (This includes an empty cart, a seller coupon for another seller's products, and a category mismatch.) |
| `MIN_ORDER_NOT_MET`   | Add items worth ₹N more to use this coupon.                                                                                                                  |

A code shorter than 3 or longer than 32 characters returns `400 VALIDATION_FAILED`.

### `DELETE /cart/coupon`

Signed in. Removes the stored coupon. Returns `200 CartView` (`coupon: null`).

### `POST /cart/preview`, **Public**

Prices a guest (localStorage) cart **without saving anything**, so the guest cart page can show live prices, stock and totals. Returns `200 CartView` with `id: "guest"`. Rate limit: 60/min.

Body: `{ items: { variantId: string, quantity: 1..10 }[] (max 50), couponCode?: string | null }`

- `items[].id` is the `variantId`, because guest lines have no line id.
- Duplicate variants are summed and capped at 10. Variants that no longer exist are dropped, with a warning.
- Variants whose product or variant is not publicly sold (draft, under review, archived, deactivated, seller not approved) are also **dropped** from `items` (this public endpoint never reveals their title, price or images), with the generic warning `"N item(s) in your cart are no longer available and were removed."`. Out-of-stock lines of public products stay in `items` with `inStock=false`.
- `couponCode` is optional. It is evaluated **without per-user checks** (the per-user limit and first-order-only are treated as satisfied), so `coupon.applied` is a preview only. An unknown code gives `coupon: { applied: false, message: "Invalid coupon code" }`, never an error. The real check happens when the customer applies the code after login.

---

## Wishlist

All wishlist endpoints require a signed-in user.

### `GET /wishlist`

Returns `200 Paginated<ProductCard>` (`ProductCard` from `@rshub/shared`), with the most recently saved first. Only products that are currently public are listed. Saved products that became hidden (archived, or the seller suspended) are **kept**, not deleted, and reappear if the product becomes public again. `total` counts only visible products.

Query: `page`, `pageSize` (≤ 100).

### `GET /wishlist/ids`

Returns `200 { productIds: string[] }`: the ids of visible saved products, newest first. Use it to fill in the heart icons on listing pages. A wishlist holds at most 500 products.

### `POST /wishlist`

Saves a product. The call is **idempotent**: saving a product twice, or two taps at once, is fine. Returns `200 { productId: string, wishlisted: true }`.

Body: `{ productId: string }`

| Status | `code`                   | When                                      |
| ------ | ------------------------ | ----------------------------------------- |
| 404    | `NOT_FOUND`              | the product doesn't exist or isn't public |
| 422    | `WISHLIST_LIMIT_REACHED` | the wishlist already has 500 products     |

### `DELETE /wishlist/:productId`

Removes a product. The call is **idempotent**: it always returns `204 No Content`, even if the product wasn't saved, and it also removes hidden saved products.

### `POST /wishlist/:productId/move-to-cart`

Adds the product to the cart (**1 unit**) and removes it from the wishlist, in one transaction. Returns `200 CartView`.

- The variant used is the **default active variant** if it is in stock. Otherwise it is the first in-stock active variant, ordered by position and then price.
- If that variant is already in the cart, its line is incremented, capped at `min(10, stock)` with a warning.
- If the move fails, nothing changes: the wishlist entry stays and the cart is untouched.

| Status | `code`               | When                                                                                     |
| ------ | -------------------- | ---------------------------------------------------------------------------------------- |
| 404    | `NOT_FOUND`          | the product isn't public, or isn't in your wishlist (including a second, concurrent tap) |
| 409    | `OUT_OF_STOCK`       | no active variant has stock (`details: { productId, available: 0 }`)                     |
| 422    | `CART_LIMIT_REACHED` | the cart already has 50 lines                                                            |

---

## Coupons

Coupon types (`CouponType`):

- `PERCENT`: `value` in bps (1–9000, so at most 90%), optionally capped by `maxDiscountPaise`.
- `FLAT`: `value` in paise (≥ 1).
- `FREE_SHIPPING`: `value` is always 0 and the coupon waives shipping.

`minOrderPaise` is compared with the subtotal of the **eligible** lines. `categoryIds` restricts the coupon to lines in those categories (or their sub-categories). A **seller-funded** coupon (`sellerId` set) only discounts that seller's lines. Redemption itself (incrementing `usedCount` and writing `CouponRedemption`) happens at order placement, which the orders API owns.

### Shared response shapes (owned by this module: `apps/api/src/modules/coupons/coupon-dto.ts`)

```ts
type CouponStatus = 'ACTIVE' | 'UPCOMING' | 'EXPIRED' | 'INACTIVE' | 'EXHAUSTED';

interface AvailableCoupon {
  // GET /coupons/available
  code: string;
  description: string | null;
  type: CouponType;
  value: number; // bps for PERCENT, paise for FLAT, 0 for FREE_SHIPPING
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  endsAt: string | null; // ISO
  firstOrderOnly: boolean;
  categoryIds: string[]; // [] = every category
  label: string; // e.g. "10% off up to ₹100 on orders of ₹499 or more"
}

interface CouponView {
  // admin + seller rows
  id: string;
  code: string;
  description: string | null;
  type: CouponType;
  value: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null; // null = unlimited
  usagePerUser: number;
  usedCount: number; // redemptions counted at order placement
  redemptionCount: number; // CouponRedemption rows for this coupon
  firstOrderOnly: boolean;
  categoryIds: string[];
  seller: { id: string; storeName: string } | null; // null = platform-funded
  isActive: boolean;
  status: CouponStatus;
  label: string;
  createdAt: string;
  updatedAt: string;
}

interface SellerCouponDetail extends CouponView {
  totalDiscountPaise: number;
} // sum of redemption discounts

interface AdminCouponDetail extends SellerCouponDetail {
  recentRedemptions: {
    // 20 newest
    id: string;
    orderId: string;
    orderNumber: string;
    user: { id: string; name: string; email: string | null };
    discountPaise: number;
    createdAt: string;
  }[];
}
```

`status` is computed with this precedence: **EXPIRED** (`endsAt` has passed) → **INACTIVE** (deactivated) → **EXHAUSTED** (`usedCount ≥ usageLimit`) → **UPCOMING** (`startsAt` is in the future) → **ACTIVE**. A coupon ending exactly now is still ACTIVE.

### Create and update body

Create uses `couponUpsertSchema` from `@rshub/shared`:

```ts
{
  code: string;                    // 3–32 letters/digits; trimmed and upper-cased; unique
  description?: string;            // ≤ 300 chars, trimmed; "" stores null
  type: 'PERCENT' | 'FLAT' | 'FREE_SHIPPING';
  value: number;                   // int ≤ 2,000,000,000; see the coupon types above
  maxDiscountPaise?: number | null;
  minOrderPaise?: number;          // default 0
  startsAt?: string | null;        // ISO-8601 date-time (or epoch ms), years 2000–2099
  endsAt?: string | null;          // must be after startsAt
  usageLimit?: number | null;      // 1..1,000,000,000; null = unlimited
  usagePerUser?: number;           // 1..10,000, default 1
  firstOrderOnly?: boolean;        // default false
  categoryIds?: string[];          // ≤ 50, each must exist; duplicates removed; default []
  sellerId?: string | null;        // admin only (a seller-funded coupon); ignored for sellers
  isActive?: boolean;              // default true
}
```

How the server normalises the body: `FREE_SHIPPING` always stores `value: 0` and `maxDiscountPaise: null`, and a `FLAT` coupon needs `value ≥ 1`.

### `GET /coupons/available`, **Public**

Returns `200 AvailableCoupon[]` (at most 50), for an "Offers" widget on the product, cart and checkout pages. Only coupons that are active, already started, not expired, not exhausted and **platform-wide** (`sellerId` null) are included. They are sorted by soonest ending, with no end date last, then newest first.

The list is cached for up to 60 seconds and refreshed immediately when any coupon is created, updated or deactivated. A coupon that was exhausted by orders in the last minute can still appear. Applying it then returns `422 COUPON_INVALID` (`USAGE_LIMIT_REACHED`).

### Admin endpoints (permission `coupons.manage`)

The SUPER_ADMIN, ADMIN and CATALOG_MANAGER roles have this permission by default. Without a session the response is `401 UNAUTHENTICATED`; without the permission it is `403 FORBIDDEN`.

#### `GET /admin/coupons`

Returns `200 Paginated<CouponView>`, newest first. It covers **all** coupons, both platform and seller-funded.

Query:

| Param              | Meaning                                                                                                                       |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `page`, `pageSize` | Pagination (pageSize ≤ 100)                                                                                                   |
| `search`           | Substring of the code (case-insensitive) or the description                                                                   |
| `status`           | `active` \| `upcoming` \| `expired` \| `inactive` \| `exhausted`. Each matches exactly the rows whose `status` is that value. |
| `scope`            | `platform` (`sellerId` null) \| `seller` (seller-funded)                                                                      |
| `sellerId`         | Only coupons funded by this seller                                                                                            |

#### `GET /admin/coupons/:id`

Returns `200 AdminCouponDetail`, or `404 NOT_FOUND`.

#### `POST /admin/coupons`

Creates a coupon. Returns `201 CouponView`. Writes the audit log entry `coupon.create`.

| Status | `code`              | When                                                                                                              |
| ------ | ------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 400    | `VALIDATION_FAILED` | bad field, percent outside 1–9000, end not after start, invalid date, or unknown category (`path: "categoryIds"`) |
| 404    | `NOT_FOUND`         | `sellerId` doesn't exist                                                                                          |
| 409    | `COUPON_CODE_TAKEN` | the code is already used (case-insensitive)                                                                       |

#### `PATCH /admin/coupons/:id`

Partial update. Returns `200 CouponView`. Writes `coupon.update` with before and after snapshots. A PATCH that changes nothing (empty body or the stored values) returns the coupon unchanged and writes no audit entry.

- Same fields as create, all optional. Omitted fields keep their stored values, and `null` clears a nullable field (`startsAt`, `endsAt`, `usageLimit`, `maxDiscountPaise`, `sellerId`).
- The **merged** coupon is re-validated against the full create rules. For example, setting `endsAt` before the stored `startsAt` returns 400.
- The **code is immutable once the coupon has been redeemed** (`usedCount > 0` or any redemption row): `409 COUPON_CODE_LOCKED`. Re-sending the same code is fine.
- Re-activate a coupon with `{ "isActive": true }`.

Errors: `400 VALIDATION_FAILED`, `404 NOT_FOUND`, `409 COUPON_CODE_TAKEN`, `409 COUPON_CODE_LOCKED`.

#### `POST /admin/coupons/:id/deactivate`

Sets `isActive: false`. Returns `200 CouponView`. The call is idempotent: deactivating an already-inactive coupon returns it unchanged and writes no audit entry (also under concurrent requests: exactly one `coupon.deactivate` entry is written). Otherwise it writes `coupon.deactivate`. Returns `404 NOT_FOUND` for an unknown id.

### Seller endpoints (`/seller/coupons`, approved sellers)

These are seller-funded coupons. `sellerId` is **always set to the caller's seller account**, and any `sellerId` in the body or query is ignored. Sellers only ever see and edit their own coupons; anyone else's returns `404 NOT_FOUND`. `categoryIds` is optional.

Access errors: `401 UNAUTHENTICATED`; `403 FORBIDDEN` (the user has no seller account); `403 SELLER_NOT_APPROVED` (the seller is pending review or suspended).

| Method and path                       | Body / query                                                                              | Response                    |
| ------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------- |
| `GET /seller/coupons`                 | `page`, `pageSize`, `search`, `status` (as for admin; `scope` and `sellerId` are ignored) | `200 Paginated<CouponView>` |
| `GET /seller/coupons/:id`             | –                                                                                         | `200 SellerCouponDetail`    |
| `POST /seller/coupons`                | create body (see above)                                                                   | `201 CouponView`            |
| `PATCH /seller/coupons/:id`           | partial body (see admin PATCH)                                                            | `200 CouponView`            |
| `POST /seller/coupons/:id/deactivate` | –                                                                                         | `200 CouponView`            |

Seller-specific rules:

- `type: 'FREE_SHIPPING'` is not allowed for sellers, because shipping is platform-funded: `400 VALIDATION_FAILED` with `path: "type"`.
- Everything else matches admin, including `409 COUPON_CODE_TAKEN` (codes are unique across the whole platform), `409 COUPON_CODE_LOCKED` and the audit entries (`coupon.create`, `coupon.update`, `coupon.deactivate`, with the seller's user as actor).

### Audit trail

Every coupon mutation writes an `AuditLog` row in the same transaction: `action` (`coupon.create` | `coupon.update` | `coupon.deactivate`), `entityType: "Coupon"`, `entityId`, the actor's user id, and `before`/`after` snapshots of the coupon fields.

---

## Error codes introduced by this module

| `code`                   | Status | Endpoint(s)                                                  |
| ------------------------ | ------ | ------------------------------------------------------------ |
| `CART_LIMIT_REACHED`     | 422    | `POST /cart/items`, `POST /wishlist/:productId/move-to-cart` |
| `ITEM_UNAVAILABLE`       | 409    | `PATCH /cart/items/:id`                                      |
| `WISHLIST_LIMIT_REACHED` | 422    | `POST /wishlist`                                             |
| `COUPON_CODE_TAKEN`      | 409    | admin and seller coupon create/update                        |
| `COUPON_CODE_LOCKED`     | 409    | admin and seller coupon update                               |

These shared codes are also used: `OUT_OF_STOCK` (409), `COUPON_INVALID` (422), `NOT_FOUND`, `VALIDATION_FAILED`, `UNAUTHENTICATED`, `FORBIDDEN`, `SELLER_NOT_APPROVED`, `CSRF_FAILED` and `RATE_LIMITED`.
