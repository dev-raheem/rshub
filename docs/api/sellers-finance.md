# Sellers & finance API: onboarding/KYC, seller dashboard, commissions, payouts

Modules: `SellersModule` (`apps/api/src/modules/sellers`), `CommissionsModule` (`…/commissions`) and
`PayoutsModule` (`…/payouts`).

## Conventions

- Every path is under **`/api/v1`**.
- **Money** is always integer **paise** (`…Paise`). **Rates** are basis points (`…Bps`, `1000` = 10%).
- **Dates** in responses are ISO-8601 UTC strings. **Date filters** (`from`, `to`, `upToDate`) are
  **IST calendar days** in `YYYY-MM-DD` format, and both ends are inclusive.
- **Lists** return `Paginated<T>` from `@rshub/shared` (`{ items, total, page, pageSize, totalPages }`).
  They accept `?page` (default 1) and `?pageSize` (1–100, default 20).
- **Errors** return `ApiErrorBody` (`{ statusCode, code, message, details?, requestId }`). Clients should
  branch on `code`, not on `message`. Every endpoint can also return:
  - `400 VALIDATION_FAILED`, with `details: [{ path, message }]`
  - `401 UNAUTHENTICATED`
  - `403 FORBIDDEN`: the caller lacks the permission
  - `403 CSRF_FAILED`: cookie sessions only
  - `404 NOT_FOUND`
- **Auth labels used below:**
  - **user**: any signed-in user.
  - **seller (any status)**: `@RequireSeller({ allowUnapproved: true })`. The caller must own a seller
    account, which can be in any status.
  - **seller**: `@RequireSeller()`. The caller's seller account must be `APPROVED`. Otherwise the call
    returns `403 SELLER_NOT_APPROVED`, or `403 FORBIDDEN` when the user has no seller account.
  - **`perm.key`**: admin RBAC permission (see `packages/shared/src/permissions.ts`).
- **Seller-scoped endpoints** only ever read or change the caller's own data. Another seller's
  resource returns **404**.
- **Sensitive values:** PAN and bank account numbers are stored encrypted (AES-256-GCM) and are only
  ever returned **masked** (`••••••234F`). The only exceptions are the explicit, audit-logged
  reveal endpoints (`POST /admin/sellers/:id/reveal` and `POST /admin/payouts/:id/bank-details`).
- **Audit:** every seller or admin mutation, document view, reveal and payout export writes an
  `AuditLog` row.

Seller status lifecycle:

```
register → DRAFT ──submit──▶ PENDING_REVIEW ──approve──▶ APPROVED ──suspend──▶ SUSPENDED
              ▲                    │                        ▲                      │
              └──(fix + submit)── REJECTED ◀──reject───┘   └──────reinstate───────┘
```

Every status change emits the domain event `seller.status_changed` and refreshes the seller user's
cached session context, so `GET /auth/me` → `seller.status` is current immediately. Suspended sellers'
products disappear from the storefront automatically (`publicProductWhere` requires seller `APPROVED`).

---

## 1. Seller onboarding / KYC

### Shared shapes

```ts
type BusinessType = 'INDIVIDUAL' | 'PROPRIETORSHIP' | 'PARTNERSHIP' | 'LLP' | 'PRIVATE_LIMITED' | 'PUBLIC_LIMITED';
type KycDocType = 'PAN' | 'GSTIN_CERT' | 'CANCELLED_CHEQUE' | 'ADDRESS_PROOF' | 'OTHER';
type DocStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

interface SellerProfileView {
  id: string; userId: string;
  storeName: string; slug: string; legalName: string; businessType: BusinessType;
  gstin: string | null;
  panMasked: string;                       // e.g. "••••••234F" — the raw PAN is never returned
  email: string; phone: string;            // phone normalised to +91XXXXXXXXXX
  description: string | null; logoUrl: string | null; bannerUrl: string | null;
  supportEmail: string | null; supportPhone: string | null; returnPolicy: string | null;
  pickupAddress: { line1: string; line2: string | null; city: string; state: string; pincode: string };
  bank: { accountHolder: string; accountNumberMasked: string; ifsc: string; bankName: string };
  status: SellerStatus;                    // 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUSPENDED'
  rejectionReason: string | null;          // latest rejection OR suspension reason; null once approved/reinstated
  approvedAt: ISODate | null; suspendedAt: ISODate | null;
  ratingAvg: number | null;
  createdAt: ISODate; updatedAt: ISODate;
}

interface SellerDocumentView {
  id: string; type: KycDocType; fileName: string; mimeType: string; sizeBytes: number;
  status: DocStatus; reviewNote: string | null; reviewedAt: ISODate | null; uploadedAt: ISODate;
}

interface OnboardingChecklist {
  items: {
    key: 'PROFILE_COMPLETE' | 'PAN_DOC' | 'BANK_PROOF' | 'GSTIN_CERT' | 'SUBMITTED' | 'APPROVED';
    label: string;
    done: boolean;                         // document items: done when a PENDING or APPROVED doc exists
    documentStatus?: DocStatus | 'MISSING' // document items only: best status for that type
  }[];                                     // GSTIN_CERT appears only when the seller declared a GSTIN
  canSubmit: boolean;                      // true → POST /seller/submit will succeed now
  missingDocuments: KycDocType[];          // mandatory types with no PENDING/APPROVED document
}

/** Returned by register, GET /seller/me, PATCH /seller/profile, PATCH /seller/bank, POST /seller/submit */
interface SellerAccountView extends SellerProfileView {
  documents: SellerDocumentView[];         // newest first
  checklist: OnboardingChecklist;
}
```

Mandatory KYC documents are `PAN` and `CANCELLED_CHEQUE`, plus `GSTIN_CERT` when `gstin` is set.

### `POST /seller/register`: user (rate limit: 10/min)

Body: `sellerRegisterSchema` (`@rshub/shared`):

```json
{
  "storeName": "Sharma Electronics", "legalName": "Sharma Electronics Pvt Ltd", "businessType": "PRIVATE_LIMITED",
  "gstin": "27AAAPL1234C1Z5", "pan": "ABCDE1234F", "email": "owner@example.in", "phone": "9876543210",
  "description": "optional",
  "pickupAddress": { "line1": "12 MG Road", "line2": null, "city": "Pune", "state": "MH", "pincode": "411001" },
  "bank": { "accountHolder": "Ravi Sharma", "accountNumber": "123456789012", "ifsc": "HDFC0001234", "bankName": "HDFC Bank" }
}
```

Creates the seller in **`DRAFT`** status. The slug is generated from `storeName`, with `-2`, `-3`, …
appended when it is already taken; it never changes afterwards. The call adds the `SELLER` role to
the user.

The PAN and bank account number are encrypted at rest, and only masked copies are stored in readable
form.

→ `201 SellerAccountView`

Errors:

- `409 SELLER_EXISTS`: the user already has a seller account.
- `409 GSTIN_TAKEN`: another seller registered this GSTIN.

### `GET /seller/me`: seller (any status)

→ `200 SellerAccountView`. This includes `status`, `rejectionReason`, the document list and the
onboarding checklist.

### `PATCH /seller/profile`: seller (any status)

Body: `sellerProfileUpdateSchema`. Every field is optional: `storeName`, `description`, `logoUrl`,
`bannerUrl` (nullable), `supportEmail`, `supportPhone`, `returnPolicy`.

Allowed in any status. Changing `storeName` does **not** change the slug.

→ `200 SellerAccountView`

### `PATCH /seller/bank`: seller (any status)

Body: the `bank` object of `sellerRegisterSchema`: `{ accountHolder, accountNumber, ifsc, bankName }`.

Only allowed while the status is `DRAFT` or `REJECTED`.

→ `200 SellerAccountView`

Errors:

- `409 BANK_CHANGE_LOCKED`: the account is under review, approved or suspended. Tell the seller to
  contact seller support, because finance must make the change through `PATCH /admin/sellers/:id/bank`.

### `POST /seller/documents`: seller (any status)

Upload the file first with `POST /uploads/kyc` (multipart field `file`; PDF, JPEG, PNG or WebP). That
call returns `{ key, fileName, mimeType, sizeBytes }`. Then attach the file:

```json
{ "type": "PAN", "key": "kyc/<yourSellerId>/….pdf", "fileName": "pan.pdf", "mimeType": "application/pdf", "sizeBytes": 123456 }
```

- `key` must start with `kyc/<your sellerId>/` and must exist in private storage.
- The server reads the stored bytes to set `mimeType` and `sizeBytes`; the client-supplied values
  are not trusted.
- A seller can attach at most 25 documents.

→ `201 SellerDocumentView` (status `PENDING`)

Errors:

- `400 INVALID_DOCUMENT_KEY`: the key is foreign, malformed or missing from storage.
- `400 INVALID_FILE`: the stored file is not an accepted type.
- `400 TOO_MANY_DOCUMENTS`
- `409 DOCUMENT_EXISTS`: that key is already attached.

### `DELETE /seller/documents/:id`: seller (any status)

Deletes the document row and the stored file.

→ `204`

Errors:

- `404`: the document doesn't exist or belongs to another seller.
- `409 DOCUMENT_LOCKED`: the seller has been approved (also applies while suspended).

### `POST /seller/submit`: seller (any status)

Allowed from `DRAFT` or `REJECTED`. Requires a `PENDING` or `APPROVED` document for every mandatory
type. On success the status becomes `PENDING_REVIEW` and `rejectionReason` is cleared. Admins holding
`sellers.manage` receive an in-app notification.

→ `200 SellerAccountView`

Errors:

- `422 KYC_DOCUMENTS_MISSING`: `details: { missing: KycDocType[] }`.
- `409 INVALID_SELLER_STATUS`: the seller is already under review or approved. `details: { status }`.

---

## 2. Seller dashboard & analytics

"Sales" means the seller's order items in **confirmed** orders (`Order.confirmedAt` set), so unpaid or
expired online orders are excluded. Revenue is the sum of `OrderItem.netPaise` (what the customer paid
for the line) over items that are **not `CANCELLED`**. Day boundaries are IST.

### `GET /seller/dashboard`: seller

→ `200`

```ts
interface SellerDashboard {
  generatedAt: ISODate;
  today: string;                      // IST date the "today" figures refer to, YYYY-MM-DD
  ordersToday: number;                // distinct orders with ≥1 of your items placed today (IST)
  pendingShipments: number;           // distinct orders with items in CONFIRMED / PROCESSING / PACKED
  revenue: { todayPaise: number; last7DaysPaise: number; last30DaysPaise: number }; // windows include today
  activeProducts: number;             // ACTIVE, not deleted
  lowStockVariants: number;           // active variants of active products with stock ≤ lowStockThreshold (includes 0)
  outOfStockVariants: number;         // … with stock = 0
  rating: { average: number | null; count: number }; // APPROVED reviews on your products, 1 decimal
  openReturns: number;                // return requests REQUESTED / APPROVED / PICKED_UP
  payouts: {                          // your settlement lines (Commission rows) by status; amount = Σ netPayablePaise
    pending: { count: number; amountPaise: number };   // not yet eligible (delivery/return window)
    eligible: { count: number; amountPaise: number };  // ready for the next payout
    inPayout: { count: number; amountPaise: number };  // in a payout awaiting approval/payment
    paid: { count: number; amountPaise: number };
  };
}
```

### `GET /seller/analytics?from=YYYY-MM-DD&to=YYYY-MM-DD`: seller

Defaults to the last 30 IST days, ending today. If only `from` is given, the range runs to today. If
only `to` is given, it covers the 30 days ending `to`. The maximum range is 366 days.

→ `200`

```ts
interface SellerAnalytics {
  from: string; to: string;                                   // resolved IST dates (inclusive)
  totals: { revenuePaise: number; orders: number; units: number; averageOrderValuePaise: number };
  series: { date: string; revenuePaise: number; orders: number; units: number }[]; // one entry per IST day, zero-filled
  topProducts: { productId: string; title: string; slug: string; imageUrl: string | null;
                 revenuePaise: number; units: number; orders: number }[];          // top 10 by revenue
  ordersByStatus: { status: OrderStatus; orders: number; items: number }[];         // item status, includes CANCELLED
  returns: { returnedItems: number; deliveredItems: number; rateBps: number };
  //   returnedItems = items in RETURN_REQUESTED…REFUNDED; deliveredItems = items DELIVERED or later
  cancellations: { cancelledItems: number; totalItems: number; rateBps: number };
}
```

The `series`, `totals` and `topProducts` fields exclude cancelled items. Items are bucketed by the day
the order was placed, using `date_trunc('day', created_at AT TIME ZONE 'Asia/Kolkata')`.

Errors:

- `400 VALIDATION_FAILED`: a bad date, or `from` is after `to`.
- `400 RANGE_TOO_LARGE`

---

## 3. Commissions (settlement lines)

A **Commission** row is the immutable settlement snapshot of **one order item**. It is created when the
order is confirmed. Rule changes never modify existing rows.

Status flow:

```
PENDING ──(delivered + return window passed, 10-minute job)──▶ ELIGIBLE ──(payout created)──▶ IN_PAYOUT ──(payout paid)──▶ PAID
   │                                                           ▲                               │
   └─(item cancelled/returned)─▶ REVERSED                      └──────(payout cancelled)───────┘
```

`netPayablePaise = gross − commission − fixed fee − GST on (commission + fee) − TCS − TDS`, clamped at 0
per line. TCS, TDS and GST rates come from platform settings (`tax.tcsRateBps`, `tax.tdsRateBps`,
`tax.commissionGstRateBps`).

```ts
type CommissionStatus = 'PENDING' | 'ELIGIBLE' | 'IN_PAYOUT' | 'PAID' | 'REVERSED';

interface CommissionLineView {
  id: string; orderItemId: string; orderId: string; orderNumber: string;
  itemTitle: string; variantTitle: string | null; sku: string; quantity: number;
  itemStatus: OrderStatus;
  sellerId: string; sellerName: string;
  rateBps: number; grossPaise: number; commissionPaise: number; fixedFeePaise: number;
  gstOnFeesPaise: number; tcsPaise: number; tdsPaise: number; netPayablePaise: number;
  status: CommissionStatus;
  eligibleAt: ISODate | null;        // delivery + return window; null until delivered
  deliveredAt: ISODate | null;
  payoutId: string | null; payoutReference: string | null;
  createdAt: ISODate;                // = order confirmation time
}

interface CommissionTotals {
  count: number; grossPaise: number; commissionPaise: number; fixedFeePaise: number;
  gstOnFeesPaise: number; tcsPaise: number; tdsPaise: number; netPayablePaise: number;
}
interface CommissionStatusBucket { status: CommissionStatus; count: number; grossPaise: number; netPayablePaise: number }
```

### `GET /seller/commissions`: seller

Query: `page`, `pageSize`, `status?` (`CommissionStatus`), `from?`, `to?` (IST dates on `createdAt`).
Any `sellerId` parameter is ignored; the list is always the caller's own.

→ `200 Paginated<CommissionLineView>`, newest first.

### `GET /seller/commission-report?from&to&format=json|csv`: seller

The range defaults to the last 30 IST days and is capped at 366 days. Lines are selected by
`createdAt`, which is the order confirmation date.

`format=json` (the default) → `200`

```ts
interface SellerCommissionReport {
  from: string; to: string;
  totals: CommissionTotals;                     // excludes REVERSED lines
  reversed: { count: number; grossPaise: number };
  byStatus: CommissionStatusBucket[];           // always all 5 statuses
}
```

`format=csv` → `200` as a file download:

- Headers: `text/csv; charset=utf-8` and
  `Content-Disposition: attachment; filename="rshub-commission-report-<from>-to-<to>.csv"`.
- The file is UTF-8 with a BOM and CRLF line endings, and amounts are in rupees with 2 decimals.
- Columns: `Date (UTC), Order number, Item, SKU, Qty, Item status, Settlement status, Commission rate (%),
  Gross (INR), Commission (INR), Fixed fee (INR), GST on fees (INR), TCS (INR), TDS (INR), Net payable (INR),
  Eligible at (UTC), Payout reference`.
- There is one row per line (REVERSED included), then a final `TOTAL … (excl. reversed)` row.

Errors: `400 RANGE_TOO_LARGE`.

### Commission rules (admin)

Rule precedence when an order is confirmed: `SELLER_CATEGORY` (deepest category) > `SELLER` >
`CATEGORY` (deepest category) > `DEFAULT` > the setting `commission.defaultRateBps`.

```ts
interface CommissionRuleView {
  id: string;
  scope: 'DEFAULT' | 'CATEGORY' | 'SELLER' | 'SELLER_CATEGORY';
  categoryId: string | null; categoryName: string | null;
  sellerId: string | null; sellerName: string | null;
  rateBps: number; fixedFeePaise: number; isActive: boolean; note: string | null;
  createdById: string | null; createdAt: ISODate; updatedAt: ISODate;
}
```

| Method & path | Permission | Notes |
|---|---|---|
| `GET /admin/commission-rules` | `commissions.manage` | Query: `page`, `pageSize`, `scope?`, `sellerId?`, `categoryId?`, `isActive?` (`true`/`false`). Returns `Paginated<CommissionRuleView>`, active rules first. |
| `GET /admin/commission-rules/:id` | `commissions.manage` | Returns `CommissionRuleView`. |
| `POST /admin/commission-rules` | `commissions.manage` | Body: `{ scope, categoryId?, sellerId?, rateBps (0–10000), fixedFeePaise? (default 0), note? }`. Returns `201 CommissionRuleView`. |
| `PATCH /admin/commission-rules/:id` | `commissions.manage` | Body (at least one field): `{ rateBps?, fixedFeePaise?, note?, isActive? }`. Scope and targets are immutable. Existing Commission rows are never changed. Returns `CommissionRuleView`. |
| `DELETE /admin/commission-rules/:id` | `commissions.manage` | Deactivates the rule (`isActive=false`) and keeps its history. Idempotent. Returns `200 CommissionRuleView`. |

Scope and field consistency (violations return `400 VALIDATION_FAILED`, with the offending field in
`details.path`):

- `DEFAULT` takes neither id.
- `CATEGORY` requires `categoryId`.
- `SELLER` requires `sellerId`.
- `SELLER_CATEGORY` requires both ids.

Errors:

- `404`: unknown `categoryId` or `sellerId`.
- `409 COMMISSION_RULE_EXISTS`: an **active** rule already exists for the same (scope, seller,
  category). This applies on create, and on re-activation through `PATCH { isActive: true }`. It is
  enforced by a partial unique index, so it holds under concurrency too.

### `GET /admin/commissions`: `commissions.manage`

Query: `page`, `pageSize`, `sellerId?`, `status?`, `from?`, `to?` (IST dates on `createdAt`).

→ `200 Paginated<CommissionLineView>` across all sellers.

### `GET /admin/commissions/summary?from&to`: `commissions.manage`

The range defaults to the last 30 IST days and is capped at 366 days.

→ `200`

```ts
interface PlatformCommissionSummary {
  from: string; to: string;
  totals: CommissionTotals;            // excludes REVERSED
  platformRevenuePaise: number;        // commission + fixed fees (before GST)
  gstOnFeesPaise: number;              // GST charged on commission + fees
  tcsCollectedPaise: number; tdsCollectedPaise: number;
  reversed: { count: number; grossPaise: number };
  byStatus: CommissionStatusBucket[];
  sellerCount: number;                 // sellers with ≥1 non-reversed line in range
}
```

---

## 4. Payouts (maker-checker)

A payout bundles a seller's `ELIGIBLE` settlement lines.

```
POST /admin/payouts (payouts.create, "maker")  → PENDING_APPROVAL      lines ELIGIBLE → IN_PAYOUT
POST /:id/approve  (payouts.approve, a DIFFERENT user — "checker") → APPROVED
POST /:id/mark-paid (payouts.approve, with bank UTR) → PAID           lines IN_PAYOUT → PAID
POST /:id/cancel   (payouts.create; any state except PAID/CANCELLED) → CANCELLED   lines → ELIGIBLE
```

A commission line can never be in two payouts. Lines are claimed with a conditional
`UPDATE … WHERE status = 'ELIGIBLE'` inside the creating transaction, and payout creation is serialised
per seller. Under concurrency, one request wins and the others get `409`.

**Eligibility job.** A job every 10 minutes (and once ~15 s after the API boots) with an advisory lock (`PayoutEligibilityService.runEligibility()`)
moves a line from `PENDING` to `ELIGIBLE` when both of these are true:

- its `eligibleAt` (delivery + return window) has passed;
- the order item is still `DELIVERED`, so there is no open return.

```ts
type PayoutStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'PAID' | 'CANCELLED';

interface PayoutView {
  id: string; reference: string;            // "PO-YYYYMM-XXXXXX" (IST month + 6 random chars)
  sellerId: string; sellerName: string;
  periodStart: ISODate; periodEnd: ISODate; // earliest / latest confirmation date of included lines
  grossPaise: number; commissionPaise: number;
  feesPaise: number;                        // fixed fees + GST on commission and fees
  taxesPaise: number;                       // TCS + TDS
  netPaise: number;                         // Σ line netPayablePaise — the amount to transfer
  itemCount: number; status: PayoutStatus;
  approvedAt: ISODate | null; paidAt: ISODate | null; utrReference: string | null;
  notes: string | null;                     // cancellation appends "[Cancelled] <reason>"
  createdAt: ISODate; updatedAt: ISODate;
}
interface PayoutBankView { accountHolder: string; accountNumberMasked: string; ifsc: string; bankName: string }

interface AdminPayoutView extends PayoutView {
  createdBy: { id: string; name: string } | null;
  approvedBy: { id: string; name: string } | null;
}
interface AdminPayoutDetailView extends AdminPayoutView {
  bank: PayoutBankView; sellerStatus: SellerStatus; lines: CommissionLineView[];
}
interface PayoutDetailView extends PayoutView {           // seller-facing
  bank: PayoutBankView; lines: CommissionLineView[];       // lines is [] once CANCELLED (they returned to ELIGIBLE)
}
interface EligibleSellerSummary {
  sellerId: string; sellerName: string; sellerStatus: string;
  payable: boolean;                          // false unless the seller is APPROVED
  count: number; grossPaise: number; commissionPaise: number; feesPaise: number; taxesPaise: number;
  netPaise: number; oldestEligibleAt: ISODate | null;
}
```

### Admin endpoints

#### `GET /admin/payouts/eligible`: `payouts.read`

Query: `page`, `pageSize`.

→ `200 Paginated<EligibleSellerSummary>`. Each item covers one seller with `ELIGIBLE` lines, sorted by
`netPaise` descending.

#### `GET /admin/payouts`: `payouts.read`

Query:

- `page`, `pageSize`
- `status?`
- `sellerId?`
- `reference?`: a prefix, case-insensitive, for example `PO-202612`
- `from?`, `to?`: IST dates on `createdAt`

→ `200 Paginated<AdminPayoutView>`, newest first.

#### `GET /admin/payouts/:id`: `payouts.read`

→ `200 AdminPayoutDetailView`

#### `GET /admin/payouts/:id/export.csv`: `payouts.read`

→ `200` CSV download (`filename="<reference>.csv"`; UTF-8 BOM; amounts in INR with 2 decimals).

- Columns: `Payout reference, Payout status, Seller, Order number, Item, SKU, Qty, Commission rate (%),
  Gross (INR), Commission (INR), Fixed fee (INR), GST on fees (INR), TCS (INR), TDS (INR),
  Net payable (INR), Delivered at (UTC), Eligible at (UTC)`.
- There is one row per line, then a `TOTAL` row. The TOTAL row carries the masked bank account,
  `itemCount`, gross, commission and net.
- Each export is audit-logged as `payout.export`.

#### `POST /admin/payouts`: `payouts.create`

Body:

```json
{ "sellerId": "…", "upToDate": "2026-12-20", "commissionIds": ["…"], "notes": "Dec cycle 1" }
```

- `upToDate` is optional. When given, only lines with `eligibleAt` on or before that IST day are
  claimed.
- `commissionIds` is optional and all-or-nothing: every listed id must be the seller's and must be
  `ELIGIBLE`.
- `notes` is optional (up to 1000 characters).
- With neither filter, all of the seller's `ELIGIBLE` lines are claimed.

→ `201 AdminPayoutDetailView` with status `PENDING_APPROVAL`.

Errors:

- `404`: unknown seller.
- `409 SELLER_SUSPENDED`
- `409 SELLER_NOT_APPROVED`: the seller is in any other non-approved status.
- `409 NOTHING_ELIGIBLE`: no lines matched. This is also the result for the losing side of a
  concurrent creation.
- `409 COMMISSIONS_NOT_ELIGIBLE`: `details: { notEligible: string[] }`. Nothing is claimed.

#### `POST /admin/payouts/:id/approve`: `payouts.approve`

The approver must be a different user from the creator. Approving notifies the seller (in-app, push and
email).

→ `200 AdminPayoutDetailView` with status `APPROVED`.

Errors:

- `403 PAYOUT_SELF_APPROVAL`
- `409 INVALID_PAYOUT_STATUS`: the payout is not `PENDING_APPROVAL`. `details: { status, allowedFrom }`.
- `409 SELLER_SUSPENDED`: cancel the payout or reinstate the seller first.

#### `POST /admin/payouts/:id/bank-details`: `payouts.approve`

Returns the **full** account number so the transfer can be executed. Only available for `APPROVED`
payouts, and audit-logged as `payout.reveal_bank`. Responses carry `Cache-Control: no-store`.

→ `200 { payoutId, reference, amountPaise, accountHolder, accountNumber, ifsc, bankName }`

Errors:

- `409 INVALID_PAYOUT_STATUS`
- `422 DECRYPTION_FAILED`

#### `POST /admin/payouts/:id/mark-paid`: `payouts.approve`

Body:

```json
{ "utrReference": "HDFCN52026122500001", "paidAt": "2026-12-24T10:00:00Z" }
```

- `utrReference` is 6–40 letters, digits or `-`, and is upper-cased.
- `paidAt` is optional, defaults to now, and cannot be in the future.

Only allowed from `APPROVED`. On success the payout becomes `PAID`, its lines become `PAID`, and the
seller is notified (in-app, push and email, including the UTR).

→ `200 AdminPayoutDetailView`

Errors: `409 INVALID_PAYOUT_STATUS`.

#### `POST /admin/payouts/:id/cancel`: `payouts.create`

Body: `{ "reason": "3–500 chars" }`.

Allowed from `DRAFT`, `PENDING_APPROVAL` or `APPROVED`. The payout becomes `CANCELLED`, and its lines
return to `ELIGIBLE` with `payoutId` cleared, so a later payout can claim them. The seller is notified
in-app if the payout had been approved.

→ `200 AdminPayoutDetailView`

Errors: `409 INVALID_PAYOUT_STATUS` (for `PAID` or `CANCELLED` payouts).

### Seller endpoints

| Method & path | Auth | Response |
|---|---|---|
| `GET /seller/payouts?page&pageSize&status?` | seller | `Paginated<PayoutView>`, own payouts only, newest first |
| `GET /seller/payouts/:id` | seller | `PayoutDetailView`. Another seller's payout returns `404`. |

---

## 5. Admin seller management

```ts
interface AdminSellerListItem {
  id: string; userId: string; storeName: string; slug: string; legalName: string; businessType: BusinessType;
  email: string; phone: string; gstin: string | null; status: SellerStatus;
  pickupCity: string; pickupState: string;
  productCount: number;          // not deleted
  activeProductCount: number;    // ACTIVE, not deleted
  gmvPaise: number;              // Σ netPaise of non-cancelled items in confirmed orders
  ratingAvg: number | null; createdAt: ISODate; approvedAt: ISODate | null;
}

interface AdminSellerDetail extends SellerProfileView {        // PAN/bank masked only
  approvedById: string | null;
  user: { id: string; name: string; email: string | null; phone: string | null; status: string };
  documents: (SellerDocumentView & { reviewedById: string | null })[];
  checklist: OnboardingChecklist;
  stats: {
    productCount: number; activeProductCount: number;
    orderCount: number;          // distinct confirmed orders containing the seller's items
    gmvPaise: number; openReturns: number;
    settlements: { status: CommissionStatus; count: number; netPayablePaise: number }[];
    payoutsPaidPaise: number;
  };
}
```

| Method & path | Permission | Body / query | Response & notes |
|---|---|---|---|
| `GET /admin/sellers` | `sellers.read` | Query: `page`, `pageSize`, `status?`, `search?` (store/legal name, email, slug, GSTIN, phone) | `Paginated<AdminSellerListItem>`, newest first |
| `GET /admin/sellers/:id` | `sellers.read` | | `AdminSellerDetail` |
| `GET /admin/sellers/:id/documents/:docId/url` | `sellers.read` | | `{ url, expiresAt, fileName, mimeType }`. The signed URL is valid for 5 minutes. Every call is audit-logged as `seller.document_view`. `Cache-Control: no-store`. |
| `POST /admin/sellers/:id/documents/:docId/review` | `sellers.manage` | `{ status: 'APPROVED' \| 'REJECTED', note? }`. `note` (3–500 chars) is **required** when rejecting. | `SellerDocumentView`. Notifies the seller (in-app and email). |
| `POST /admin/sellers/:id/reveal` | `sellers.manage` | `{ field: 'pan' \| 'bankAccount', reason? }` | `{ field, value }`, the decrypted value. The `seller.reveal` audit row is written **before** decrypting; if it can't be written, nothing is revealed. `Cache-Control: no-store`. `422 DECRYPTION_FAILED` if the stored value is corrupt. |
| `POST /admin/sellers/:id/approve` | `sellers.manage` | | `AdminSellerDetail`. Only from `PENDING_REVIEW`, and only when every mandatory document is `APPROVED`. Sets `approvedAt` and `approvedById`. |
| `POST /admin/sellers/:id/reject` | `sellers.manage` | `{ reason }` (3–500 chars) | `AdminSellerDetail`. `PENDING_REVIEW` → `REJECTED`, with `rejectionReason = reason`. The seller can fix the issues and resubmit. |
| `POST /admin/sellers/:id/suspend` | `sellers.manage` | `{ reason }` | `AdminSellerDetail`. `APPROVED` → `SUSPENDED`. Sets `suspendedAt`; `rejectionReason = reason`. The seller's products are hidden immediately and new payouts are refused. |
| `POST /admin/sellers/:id/reinstate` | `sellers.manage` | | `AdminSellerDetail`. `SUSPENDED` → `APPROVED`; clears `suspendedAt` and `rejectionReason`. |
| `PATCH /admin/sellers/:id/bank` | `sellers.manage` | `{ accountHolder, accountNumber, ifsc, bankName, note }`. `note` (3–500 chars) records how finance verified the change. | `AdminSellerDetail`. Allowed in any status. Audit-logged as `seller.bank_update_admin`. The seller is notified. |

The seller is notified in-app, by push and by email on every decision: approve, reject, suspend,
reinstate, document review and bank change.

Errors for the decision endpoints:

- `409 INVALID_SELLER_STATUS`: the action is not allowed from the current status.
  `details: { status, allowedFrom }`.
- `422 KYC_DOCUMENTS_NOT_APPROVED`: approve only. `details: { pending: KycDocType[] }`.

---

## Error code index (this area)

| Code | HTTP | Where |
|---|---|---|
| `SELLER_EXISTS` | 409 | register |
| `GSTIN_TAKEN` | 409 | register |
| `SELLER_NOT_APPROVED` | 403 / 409 | 403: any `seller` endpoint called by an unapproved or suspended seller. 409: payout creation for a seller that is not approved. |
| `BANK_CHANGE_LOCKED` | 409 | `PATCH /seller/bank` |
| `INVALID_DOCUMENT_KEY` | 400 | `POST /seller/documents` |
| `DOCUMENT_EXISTS` | 409 | `POST /seller/documents` |
| `TOO_MANY_DOCUMENTS` | 400 | `POST /seller/documents` |
| `DOCUMENT_LOCKED` | 409 | `DELETE /seller/documents/:id` |
| `KYC_DOCUMENTS_MISSING` | 422 | submit |
| `KYC_DOCUMENTS_NOT_APPROVED` | 422 | admin approve |
| `INVALID_SELLER_STATUS` | 409 | submit, approve, reject, suspend, reinstate |
| `DECRYPTION_FAILED` | 422 | reveal endpoints |
| `RANGE_TOO_LARGE` | 400 | analytics, commission report, commission summary |
| `COMMISSION_RULE_EXISTS` | 409 | commission rule create or re-activate |
| `SELLER_SUSPENDED` | 409 | payout create or approve |
| `NOTHING_ELIGIBLE` | 409 | payout create |
| `COMMISSIONS_NOT_ELIGIBLE` | 409 | payout create with `commissionIds` |
| `PAYOUT_SELF_APPROVAL` | 403 | payout approve |
| `INVALID_PAYOUT_STATUS` | 409 | payout approve, mark-paid, cancel, bank-details |
