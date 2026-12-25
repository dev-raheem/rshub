# Platform admin API: analytics, customers, staff & roles, audit, settings, CMS, newsletter, reviews, support

Owner: platform-admin workstream (`AdminModule`, `CmsModule`, `ReviewsModule`, `SupportModule`).

All paths are under **`/api/v1`**. Money is integer **paise**; rates are **basis points**. Dates in
responses are ISO-8601 strings (UTC). Lists return `Paginated<T>` from `@rshub/shared`
(`{ items, total, page, pageSize, totalPages }`; query `page` default 1, `pageSize` default 24, max 100).

**Auth column**

| Value | Meaning |
|---|---|
| Public | No session needed |
| User | Any signed-in user (cookie + CSRF on web, `Authorization: Bearer` on mobile) |
| `perm.key` | Signed-in user whose roles grant that permission (`@rshub/shared` `PERMISSIONS`) |

**Common errors** (body `{ statusCode, code, message, details? }`; branch on `code`):
`401 UNAUTHENTICATED`, `403 FORBIDDEN` (missing permission), `400 VALIDATION_FAILED` (zod; `details`
lists issues), `404 NOT_FOUND`, `409 CONFLICT` (unique violations), `429 TOO_MANY_REQUESTS`,
`503 NOT_CONFIGURED`. Area-specific codes are listed with each endpoint.

Every admin mutation below writes an `AuditLog` row (action given in the tables) with the actor,
request id, IP and before/after snapshots (secrets are never stored).

---

## 1. Analytics (`analytics.read`)

### Revenue definition

An order is a **revenue order** when either
- it was paid online and the payment was captured: `paymentMethod = RAZORPAY` and
  `paymentStatus ∈ {CAPTURED, PARTIALLY_REFUNDED, REFUNDED}`, or
- it is cash on delivery and not cancelled: `paymentMethod = COD` and `status ≠ CANCELLED`.

Order-level revenue is `Order.totalPaise` (GST-inclusive, after discounts, including shipping and the
COD fee). Revenue is **gross of refunds**; refunds are reported separately in `overview.refunds`.
Item-level revenue (top products, top sellers, categories) is `OrderItem.netPaise` for items of
revenue orders whose item status is not `CANCELLED`. Orders are bucketed by `Order.placedAt`.

**All date boundaries are IST (Asia/Kolkata).** `from`/`to` query params are IST calendar dates
`YYYY-MM-DD`, both inclusive. Defaults: the last 30 IST days ending today. An order placed at
`2026-03-10T19:00Z` belongs to IST day `2026-03-11`. Invalid or reversed ranges and ranges that are
too long return `400 INVALID_DATE_RANGE` (sales: max 366 days or 120 months; other reports: max 3660 days).

Range reports respond with `{ from, to, ... }` echoing the resolved range.

| Method & path | Query | Response |
|---|---|---|
| GET `/admin/analytics/overview` | none | `AnalyticsOverview` (below) |
| GET `/admin/analytics/sales` | `from?`, `to?`, `granularity=day\|month` (default `day`) | `{ from, to, granularity, series: { date, revenuePaise, orders, units }[] }`. Zero-filled: one entry per IST day (`date = YYYY-MM-DD`) or month (`date = YYYY-MM-01`). |
| GET `/admin/analytics/top-products` | `from?`, `to?`, `limit` 1-50 (default 10) | `{ from, to, items: { productId, title, slug, imageUrl, sellerId, storeName, units, orders, revenuePaise }[] }` sorted by `revenuePaise` desc. `slug`/`imageUrl`/`sellerId`/`storeName` are `null` if the product was deleted. |
| GET `/admin/analytics/top-sellers` | `from?`, `to?`, `limit` 1-50 | `{ from, to, items: { sellerId, storeName, slug, status, units, orders, revenuePaise }[] }` |
| GET `/admin/analytics/orders-by-status` | `from?`, `to?` | `{ from, to, items: { status: OrderStatus, count }[] }`: all orders placed in range (not only revenue orders), every status present. |
| GET `/admin/analytics/payment-methods` | `from?`, `to?` | `{ from, to, items: [{ method: 'RAZORPAY', orders, revenuePaise }, { method: 'COD', ... }] }` (revenue orders only) |
| GET `/admin/analytics/categories` | `from?`, `to?` | `{ from, to, items: { categoryId, name, slug, units, orders, revenuePaise }[] }`: item revenue rolled up to **top-level** categories; every top-level category present, sorted by revenue desc. |

```ts
interface AnalyticsOverview {
  revenue: { totalPaise: number; todayPaise: number; monthPaise: number }; // all-time / IST today / IST calendar month
  orders: { total: number; today: number; pending: number };              // total & today = revenue orders; pending = orders in CONFIRMED|PROCESSING|PACKED
  aovPaise: number;                                                        // revenue.totalPaise / orders.total (rounded), 0 when none
  customers: number;                                                       // users with the CUSTOMER role, not DELETED
  sellers: { total: number; pending: number; approved: number; suspended: number }; // pending = PENDING_REVIEW
  products: { active: number; pendingReview: number; outOfStock: number }; // outOfStock = ACTIVE products with totalStock 0
  refunds: { pendingCount: number; processedPaise: number };
}
```

---

## 2. Customers & DPDP data requests

### Customer views

```ts
interface AdminCustomerListItem {
  id: string; name: string; email: string | null; phone: string | null; avatarUrl: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | 'DELETED'; emailVerified: boolean; phoneVerified: boolean;
  createdAt: string; lastLoginAt: string | null;
  orderCount: number; totalSpentPaise: number; lastOrderAt: string | null; // revenue orders only (see §1)
}
interface AdminCustomerDetail extends AdminCustomerListItem {
  roles: string[]; marketingOptIn: boolean; personalizationEnabled: boolean; deletedAt: string | null;
  seller: { id: string; storeName: string; slug: string; status: string } | null;
  addresses: Address[];            // @rshub/shared
  recentOrders: OrderSummary[];    // @rshub/shared, latest 10
  counts: { tickets: number; openTickets: number; reviews: number };
}
```

| Method & path | Auth | Request | Response / notes |
|---|---|---|---|
| GET `/admin/customers` | `customers.read` | query `q?` (name, email or phone), `status?` `ACTIVE\|SUSPENDED\|DELETED` (default: all but DELETED), `sort` `newest\|oldest\|name`, `page`, `pageSize` | `Paginated<AdminCustomerListItem>` (users holding the CUSTOMER role) |
| GET `/admin/customers/:id` | `customers.read` | | `AdminCustomerDetail`; 404 if unknown |
| POST `/admin/customers/:id/suspend` | `customers.manage` | `{ reason: string (3-500) }` | `AdminCustomerListItem`. Sets `SUSPENDED`, revokes **all** sessions, invalidates the cached user context and emails the user. Audit `customer.suspend`. Errors: `403 CANNOT_MODIFY_SELF`, `403 SUPER_ADMIN_REQUIRED` (target is a Super Admin and caller is not), `409 LAST_SUPER_ADMIN`, `409 INVALID_ACCOUNT_STATE` (already suspended/deleted) |
| POST `/admin/customers/:id/reactivate` | `customers.manage` | | `AdminCustomerListItem`; status `ACTIVE`, clears login lockout. Audit `customer.reactivate`. Errors: `403 SUPER_ADMIN_REQUIRED` (target is a Super Admin and caller is not), `409 INVALID_ACCOUNT_STATE` unless SUSPENDED |

### Data requests (customers.manage)

```ts
interface DataRequestView {
  id: string; type: 'EXPORT' | 'DELETE'; status: 'PENDING' | 'COMPLETED' | 'REJECTED';
  note: string | null; createdAt: string; completedAt: string | null;
  user: { id: string; name: string; email: string | null; phone: string | null; status: string };
}
```

| Method & path | Request | Response / notes |
|---|---|---|
| GET `/admin/data-requests` | query `status?`, `type?`, `page`, `pageSize` | `Paginated<DataRequestView>` (newest first) |
| POST `/admin/data-requests/:id/complete` | none | `DataRequestView`. **EXPORT**: marked COMPLETED and the user is notified. **DELETE**: the account is anonymised in one transaction: name `Deleted user`; email, phone, passwordHash and avatar set to null; status `DELETED`; `deletedAt` set; addresses, sessions, device tokens, product views, wishlist and cart deleted. **Orders and invoices are kept** for legal retention. Audit `data_request.complete`. Errors: `409 REQUEST_ALREADY_PROCESSED`, `403 CANNOT_MODIFY_SELF`, `409 STAFF_ACCOUNT` (remove staff roles first), `409 SELLER_ACCOUNT_ACTIVE`, `409 ACTIVE_ORDERS` (orders still in fulfilment/after-sales) |
| POST `/admin/data-requests/:id/reject` | `{ note: string (3-500) }` | `DataRequestView`; the user is notified with the note. Audit `data_request.reject`. `409 REQUEST_ALREADY_PROCESSED` |

---

## 3. Staff & roles (`roles.manage`)

```ts
interface RoleView {
  id: string; key: string; name: string; description: string | null; isSystem: boolean;
  permissions: Permission[]; userCount: number; createdAt: string; updatedAt: string;
}
interface StaffMemberView {
  id: string; name: string; email: string | null; phone: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
  roles: { id: string; key: string; name: string; isSystem: boolean; isStaffRole: boolean }[];
  permissions: Permission[];       // effective, union of all roles
  invitePending: boolean;          // invited, has not set a password yet
  lastLoginAt: string | null; createdAt: string;
}
```

| Method & path | Request | Response / notes |
|---|---|---|
| GET `/admin/permissions` | | `{ key: Permission, description: string }[]` (the `PERMISSIONS` catalogue) |
| GET `/admin/roles` | | `RoleView[]` (system roles first) |
| POST `/admin/roles` | `{ key: UPPER_SNAKE (3-40), name (2-60), description?: string\|null, permissions: Permission[] (≥1) }` | `201 RoleView` (custom role, `isSystem=false`). Audit `role.create`. `409 ROLE_KEY_TAKEN`; `403 PRIVILEGE_ESCALATION` if you grant permissions you do not hold yourself |
| PATCH `/admin/roles/:id` | `{ name?, description?, permissions? }` | `RoleView`. System roles: only name/description (`403 SYSTEM_ROLE_IMMUTABLE` for permissions, which also covers SUPER_ADMIN). Holders' cached contexts are invalidated so changes apply immediately. Audit `role.update` |
| DELETE `/admin/roles/:id` | | `204`. Custom roles only (`403 SYSTEM_ROLE_IMMUTABLE`); `409 ROLE_IN_USE` while assigned. Audit `role.delete` |
| GET `/admin/staff` | query `q?`, `status?` `ACTIVE\|SUSPENDED`, `page`, `pageSize` | `Paginated<StaffMemberView>`: users holding at least one role with at least one permission |
| POST `/admin/staff` | `{ email, name?, roleKeys: string[] (1-10) }` | `201 { staff: StaffMemberView, invited: boolean, emailSent: boolean }`. Existing account: the roles are **added** (existing roles such as CUSTOMER kept) and the user is notified. New email: an account is created **without a password** and a set-password link `WEB_URL/reset-password?token=…` is emailed (a `PASSWORD_RESET` VerificationToken, sha256-hashed, same format as `/auth/password/reset`). Audit `staff.invite` (new account) or `staff.roles_update` (existing account). Errors: `400 UNKNOWN_ROLE`, `400 NOT_A_STAFF_ROLE` (role without permissions), `409 ACCOUNT_SUSPENDED`, `503 NOT_CONFIGURED` (production without SMTP) |
| POST `/admin/staff/:userId/resend-invite` | | `{ emailSent }`. Issues a fresh set-password link. `409 INVITE_NOT_PENDING`. Audit `staff.invite_resend` |
| PATCH `/admin/staff/:userId/roles` | `{ roleKeys: string[] (0-10) }` | `StaffMemberView`. Replaces the user's **staff** roles (non-staff roles such as CUSTOMER/SELLER are kept; `[]` removes staff access). Audit `staff.roles_update` |

**Guards** (role grants, role changes, suspension):
- You cannot change your own roles: `403 CANNOT_MODIFY_SELF`.
- Only a Super Admin can grant, revoke or change `SUPER_ADMIN`: `403 SUPER_ADMIN_REQUIRED`.
- You cannot grant permissions you do not hold: `403 PRIVILEGE_ESCALATION`.
- The last active Super Admin can never be demoted or suspended: `409 LAST_SUPER_ADMIN`.
- Every change invalidates the affected users' cached auth context.

---

## 4. Audit log (`audit.read`)

GET `/admin/audit-logs`

Query: `actorId?`, `action?` (**prefix** match, e.g. `staff.` or `customer.suspend`), `entityType?`
(exact, e.g. `User`, `Review`), `entityId?`, `from?`/`to?` (IST date `YYYY-MM-DD` or ISO datetime;
date-only `to` is inclusive of that whole IST day), `page`, `pageSize`.

Response: `Paginated<AuditLogView>`, newest first.

```ts
interface AuditLogView {
  id: string; action: string; entityType: string; entityId: string | null;
  before: unknown; after: unknown; ip: string | null; userAgent: string | null; requestId: string | null;
  createdAt: string; actor: { id: string; name: string; email: string | null } | null;
}
```

---

## 5. Settings & integrations

| Method & path | Auth | Request | Response / notes |
|---|---|---|---|
| GET `/admin/settings` | `settings.manage` | | `AdminSettingView[]`, one per `DEFAULT_SETTINGS` key: `{ key, value, defaultValue, isDefault, updatedAt, updatedById }` |
| PUT `/admin/settings/:key` | `settings.manage` | `{ value }` | `AdminSettingView`. Unknown key: `404`. Validation per key (below): `400 VALIDATION_FAILED` with `details[].path` like `value.email`. Setting `shipping.provider` to `SHIPROCKET` without Shiprocket credentials: `503 NOT_CONFIGURED`. Audit `settings.update` |
| GET `/admin/integrations` | `settings.manage` | | `Record<'razorpay'\|'razorpayWebhook'\|'smtp'\|'msg91'\|'fcm'\|'s3'\|'shiprocket'\|'ai'\|'sentry', { configured: boolean, missingEnv: string[] }>`. `missingEnv` lists env var **names** only (e.g. `RAZORPAY_KEY_SECRET`, `STORAGE_DRIVER=s3`), never values |
| GET `/settings/public` | Public | | `PublicSettings` (below) |

Per-key value rules:

| Key | Value |
|---|---|
| `shipping.freeThresholdPaise`, `shipping.feePaise`, `payment.codFeePaise`, `payment.codMaxOrderPaise` | integer ≥ 0 (paise) |
| `tax.tcsRateBps`, `tax.tdsRateBps`, `tax.commissionGstRateBps`, `commission.defaultRateBps` | integer 0-10000 |
| `payment.codEnabled`, `payment.razorpayEnabled` | boolean |
| `shipping.provider` | `'MANUAL' \| 'SHIPROCKET'` |
| `returns.defaultWindowDays` | integer 0-30 |
| `platform.grievanceOfficer` | `{ name, email, phone, address }` (strict, all required) |
| `platform.legalEntity` | `{ name, gstin (valid GSTIN or ''), cin (letters/digits/-, may be ''), address }` (strict) |

```ts
interface PublicSettings {
  freeShippingThresholdPaise: number; shippingFeePaise: number;
  codEnabled: boolean; codFeePaise: number; codMaxOrderPaise: number;
  returnWindowDays: number;
  grievanceOfficer: { name: string; email: string; phone: string; address: string };
  legalEntity: { name: string; gstin: string; cin: string; address: string };
  razorpayEnabled: boolean; // Razorpay keys configured on the server AND setting payment.razorpayEnabled
}
```

---

## 6. CMS: banners & homepage (`cms.manage` for admin routes)

URLs (`imageUrl`, `mobileImageUrl`, `linkUrl`, `viewAllUrl`) must be a site path starting with `/`
or an `http(s)://` URL (`javascript:`, `data:` and `//host` are rejected). Upload images first with
`POST /uploads/images?purpose=banner`.

### Banners

```ts
interface AdminBannerView {
  id: string; title: string; subtitle: string | null; imageUrl: string; mobileImageUrl: string | null;
  linkUrl: string | null; ctaLabel: string | null; bgColor: string | null; // #RRGGBB
  placement: 'HOME_HERO' | 'HOME_STRIP' | 'CATEGORY_TOP'; position: number;
  startsAt: string | null; endsAt: string | null; isActive: boolean;
  live: boolean; // active and inside its schedule now
  createdAt: string; updatedAt: string;
}
```

| Method & path | Request | Response / notes |
|---|---|---|
| GET `/admin/banners` | query `placement?` | `AdminBannerView[]` ordered by placement, position |
| GET `/admin/banners/:id` | | `AdminBannerView` |
| POST `/admin/banners` | `{ title (1-120), imageUrl, subtitle?, mobileImageUrl?, linkUrl?, ctaLabel? (≤40), bgColor?, placement? (default HOME_HERO), position? (default: last in placement), isActive? (default true), startsAt?, endsAt? }` | `201 AdminBannerView`. `endsAt` must be after `startsAt`. Audit `banner.create` |
| PATCH `/admin/banners/:id` | any subset of the create fields (`null` clears optional ones) | `AdminBannerView`. Audit `banner.update` |
| DELETE `/admin/banners/:id` | | `204`. Audit `banner.delete` |
| POST `/admin/banners/reorder` | `{ ids: string[] }` (unique, 1-200) | `200 AdminBannerView[]` of the given ids in their new order. Listed ids are placed first in the given order; other banners keep their relative order after them. `404` with `details.missing` for unknown ids. Audit `banner.reorder` |
| GET `/banners` | Public. query `placement` (default `HOME_HERO`) | `Banner[]` (`@rshub/shared`): active, inside schedule, position order. Cached 60 s |

### Homepage sections

Section types (`HomeSectionType`): `HERO_BANNERS, DEALS, FLASH_SALE, BEST_SELLERS, TRENDING,
NEW_ARRIVALS, RECOMMENDED, TOP_BRANDS, FEATURED_CATEGORIES, RECENTLY_VIEWED, PRODUCT_LIST, PROMO_STRIP`.

`config` is validated per type (strict: unknown keys are rejected). Every type accepts
`limit` (int 4-24, default 12; banners default 10) and `viewAllUrl`.

| Type | Extra config | `/home` content |
|---|---|---|
| `HERO_BANNERS` | none | `banners`: live `HOME_HERO` banners |
| `PROMO_STRIP` | none | `banners`: live `HOME_STRIP` banners |
| `DEALS` | `productIds?` **or** `categorySlug?` | `products`: the listed products, else in-stock products with `discountPercent ≥ 30` (optionally in the category subtree), by discount desc |
| `FLASH_SALE` | `productIds` (required), `endsAt` (ISO datetime in the future, required) | `products` + `endsAt` (countdown target). **Hidden once `endsAt` has passed** |
| `BEST_SELLERS` | `categorySlug?` | in-stock products by `soldCount` desc |
| `TRENDING` | `categorySlug?` | products published in the last 60 days by `viewCount` desc, topped up by `soldCount` desc |
| `NEW_ARRIVALS` | `categorySlug?` | in-stock products by `publishedAt` desc |
| `PRODUCT_LIST` | exactly one of `productIds` or `categorySlug` | the listed products (in the given order) or the category subtree by `soldCount` desc |
| `TOP_BRANDS` | `brandIds?` | `brands`: the listed active brands, else featured active brands |
| `FEATURED_CATEGORIES` | `categoryIds?` | `categories`: the listed active categories, else active top-level categories with an image |
| `RECOMMENDED` | none | returned **without** `products`: clients fetch `GET /recommendations/for-you` |
| `RECENTLY_VIEWED` | none | returned **without** `products`: clients fetch `GET /me/recently-viewed` (signed-in users) |

Referenced ids and slugs must exist: `400 INVALID_REFERENCE` with `details: { field, ids }[]`.

```ts
interface AdminHomeSectionView {
  id: string; type: HomeSectionType; title: string; subtitle: string | null; position: number;
  isActive: boolean; config: object; startsAt: string | null; endsAt: string | null; live: boolean;
  createdAt: string; updatedAt: string;
}
```

| Method & path | Request | Response / notes |
|---|---|---|
| GET `/admin/home-sections` | | `AdminHomeSectionView[]` in position order |
| GET `/admin/home-sections/:id` | | `AdminHomeSectionView` |
| POST `/admin/home-sections` | `{ type, title (1-120), subtitle?, config?, position?, isActive? (default true), startsAt?, endsAt? }` | `201 AdminHomeSectionView`. Audit `home_section.create` |
| PATCH `/admin/home-sections/:id` | any subset except `type` (immutable). `config`, when sent, **replaces** the whole config and is validated for the section's type | `AdminHomeSectionView`. Audit `home_section.update` |
| DELETE `/admin/home-sections/:id` | | `204`. Audit `home_section.delete` |
| POST `/admin/home-sections/reorder` | `{ ids: string[] }` | `200 AdminHomeSectionView[]` (all sections, new order). Same semantics as banner reorder. Audit `home_section.reorder` |

### GET `/home` (Public)

Response: `HomePage` (`@rshub/shared`): `{ sections: HomeSection[] }`. Only active sections inside
their schedule, in position order. Sections that resolve to no content (no live banners, no matching
products, ended flash sale) are omitted, except `RECOMMENDED` and `RECENTLY_VIEWED`, which are always
returned without products. Products are `ProductCard`s of publicly visible products (active, approved
seller), with `freeShipping` computed from the current `shipping.freeThresholdPaise` setting.

Caching: `/home` and `/banners` are cached in Redis for **60 s**. Any CMS mutation clears the cache
immediately, and so do catalog `product.changed` (except stock-only changes) and `seller.status_changed` events.

---

## 7. Newsletter

| Method & path | Auth | Request | Response / notes |
|---|---|---|---|
| POST `/newsletter` | Public, throttled 5/min per client | `{ email, source?: string (≤40, [a-z0-9_-]) }` | `200 { subscribed: true }`. Idempotent: email is trimmed and lower-cased; an existing subscriber is unchanged; a previously unsubscribed address is re-subscribed |
| GET `/admin/newsletter` | `cms.manage` | query `q?` (email contains), `status?` `subscribed\|unsubscribed`, `page`, `pageSize` | `Paginated<{ id, email, source: string\|null, subscribed: boolean, subscribedAt, unsubscribedAt: string\|null }>` newest first |
| GET `/admin/newsletter/export.csv` | `cms.manage` | query `q?`, `status?` | `text/csv` attachment `rshub-newsletter-YYYY-MM-DD.csv`, header `email,source,status,subscribedAt,unsubscribedAt`, CRLF lines, formula-injection safe; header `X-Total-Count`. Max 100 000 rows. Audit `newsletter.export` |

---

## 8. Reviews

```ts
// GET /products/:productId/reviews
interface ProductReviewsPage extends Paginated<Review> { summary: ReviewSummary } // Review, ReviewSummary from @rshub/shared

// The author's own review
interface MyReviewView extends Review {
  productId: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; rejectionReason: string | null; updatedAt: string;
  product: { id: string; slug: string; title: string; imageUrl: string | null };
}

interface AdminReviewView {
  id: string; rating: number; title: string | null; body: string | null; images: string[];
  status: 'PENDING' | 'APPROVED' | 'REJECTED'; rejectionReason: string | null; helpfulCount: number;
  verifiedPurchase: boolean; orderItemId: string | null; createdAt: string; updatedAt: string;
  moderatedAt: string | null; moderatedBy: { id: string; name: string } | null;
  product: { id: string; slug: string; title: string; sellerId: string; storeName: string };
  user: { id: string; name: string; email: string | null; status: string };
}
```

`Review.author` is the first name plus the last-name initial (`"Asha Rani Verma"` → `"Asha V."`;
single names are shown as-is; erased accounts show `"RSHUB Customer"`). `verifiedPurchase` is true
when the review is linked to an order item.

| Method & path | Auth | Request | Response / notes |
|---|---|---|---|
| GET `/products/:productId/reviews` | Public | query `sort` `recent\|helpful\|rating_high\|rating_low` (default recent), `rating?` 1-5, `page`, `pageSize` | `ProductReviewsPage`: APPROVED reviews only. `summary` covers all APPROVED reviews and ignores the `rating` filter (`ratingAvg` rounded to 1 decimal). `404` if the product is not publicly visible |
| POST `/products/:productId/reviews` | User | `reviewSchema`: `{ rating: 1-5, title? (≤120), body? (≤4000), images?: string[] (≤5) }` | `201 MyReviewView` with status `PENDING`. Allowed only when the user has an order item for the product in `DELIVERED` or a later after-sales status (`RETURN_REQUESTED`, `RETURN_APPROVED`, `RETURNED`, `REFUND_INITIATED`, `REFUNDED`): otherwise `403 REVIEW_NOT_ELIGIBLE`. One review per product per user: `409 REVIEW_EXISTS` with `details.reviewId` (use PATCH instead) |
| PATCH `/reviews/:id` | User (author) | any of `rating`, `title` (null clears), `body` (null clears), `images` | `MyReviewView`. Goes back to `PENDING` (rejection reason cleared); if it was APPROVED, ratings are recomputed. `404` for other users' reviews |
| DELETE `/reviews/:id` | User (author) | | `204`. Recomputes ratings if it was APPROVED; clears its helpful votes. `404` for others' reviews |
| POST `/reviews/:id/helpful` | User | | `200 { helpfulCount, counted }`. One vote per user (Redis set): repeat calls return `counted: false` without incrementing. `400 CANNOT_VOTE_OWN_REVIEW`; `404` unless the review is APPROVED |
| GET `/me/reviews` | User | `page`, `pageSize` | `Paginated<MyReviewView>` (all statuses, newest first) |
| GET `/admin/reviews` | `reviews.moderate` | query `status?`, `productId?`, `userId?`, `rating?`, `sort` `newest\|oldest`, `page`, `pageSize` | `Paginated<AdminReviewView>` |
| GET `/admin/reviews/:id` | `reviews.moderate` | | `AdminReviewView` |
| POST `/admin/reviews/:id/approve` | `reviews.moderate` | | `AdminReviewView`. Audit `review.approve`; the author is notified. `409 INVALID_REVIEW_STATUS` if already approved |
| POST `/admin/reviews/:id/reject` | `reviews.moderate` | `{ reason: string (3-500) }` | `AdminReviewView`. Audit `review.reject`; the author is notified with the reason. `409 INVALID_REVIEW_STATUS` if already rejected |

**Ratings.** Whenever a review enters or leaves `APPROVED` (approve, reject, author edit or delete),
`Product.ratingAvg`/`ratingCount` are recomputed from the product's APPROVED reviews, and
`Seller.ratingAvg` from all APPROVED reviews across the seller's products (`null` when none), in the
same transaction. A `product.changed` event is then emitted so catalog/CMS caches refresh.

---

## 9. Support tickets

Priority: `1 LOW`, `2 NORMAL` (default), `3 HIGH`, `4 URGENT`. Status: `OPEN`, `IN_PROGRESS`, `RESOLVED`, `CLOSED`.

```ts
interface SupportMessageView { id: string; body: string; isStaff: boolean; authorName: string; createdAt: string }
interface SupportTicketSummary {
  id: string; subject: string; status: TicketStatus; priority: number;
  order: { id: string; orderNumber: string } | null; messageCount: number;
  lastMessage: { body: string; isStaff: boolean; createdAt: string } | null; // body truncated to 160 chars
  createdAt: string; updatedAt: string;
}
interface SupportTicketDetail extends SupportTicketSummary { messages: SupportMessageView[] } // staff messages show authorName "RSHUB Support"

interface AdminSupportTicketSummary extends SupportTicketSummary {
  customer: { id: string; name: string; email: string | null; phone: string | null; status: string };
  assignedTo: { id: string; name: string; email: string | null } | null;
  aiConversationId: string | null;
}
interface AdminSupportTicketDetail extends AdminSupportTicketSummary {
  order: { id; orderNumber; status; paymentMethod; paymentStatus; totalPaise; placedAt } | null;
  messages: (SupportMessageView & { author: { id: string; name: string; email: string | null } | null })[];
}
```

| Method & path | Auth | Request | Response / notes |
|---|---|---|---|
| POST `/support/tickets` | User, throttled 10/min | `supportTicketSchema`: `{ subject (3-150), message (5-4000), orderId? }` | `201 SupportTicketDetail` (status OPEN). `orderId` must be one of the caller's orders, else `404`. All active users with `support.manage` get an in-app notification |
| GET `/support/tickets` | User | query `status?`, `page`, `pageSize` | `Paginated<SupportTicketSummary>` (own tickets, recently updated first) |
| GET `/support/tickets/:id` | User | | `SupportTicketDetail`; `404` for other users' tickets |
| POST `/support/tickets/:id/messages` | User, throttled 30/min | `{ body (1-4000) }` | `201 SupportTicketDetail`. A `RESOLVED` ticket is reopened (`OPEN`); `CLOSED` tickets: `409 TICKET_CLOSED`. Notifies the assignee (or all support staff if unassigned) |
| GET `/admin/support/tickets` | `support.manage` | query `status?`, `priority?` 1-4, `assignee?` (`me`, `unassigned` or a user id), `search?` (ticket id, subject, order number, customer name/email/phone), `sort` `recent\|oldest\|priority`, `page`, `pageSize` | `Paginated<AdminSupportTicketSummary>` |
| GET `/admin/support/tickets/:id` | `support.manage` | | `AdminSupportTicketDetail` |
| POST `/admin/support/tickets/:id/messages` | `support.manage` | `{ body (1-4000) }` | `201 AdminSupportTicketDetail`. Staff message (`isStaff`), `OPEN` → `IN_PROGRESS`. The customer is notified in-app, by push and by email. Audit `support.reply` |
| PATCH `/admin/support/tickets/:id` | `support.manage` | `{ status?, priority? (1-4), assignedToId?: string \| null }` (at least one) | `AdminSupportTicketDetail`. Assignee must be an active user holding `support.manage`: else `400 INVALID_ASSIGNEE`. Moving to RESOLVED/CLOSED notifies the customer; a new assignee is notified. Audit `support.update` |
