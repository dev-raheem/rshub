# Catalog, search & inventory API

Module: `CatalogModule` (`apps/api/src/modules/catalog`). All paths are prefixed with `/api/v1`.
Shared response types (`ProductCard`, `ProductDetail`, `CategoryNode`, `CategoryDetail`, `BrandSummary`,
`SearchResult`, `SearchFacets`, `SellerPublicProfile`, `Paginated<T>`) come from `@rshub/shared`
(`packages/shared/src/types.ts`). Catalog-specific shapes (`SearchSuggestions`, `BrandDetail`,
`SitemapEntry`, `Managed*`, `Inventory*`, `Admin*View`, `StockAdjustResult`) are defined in
`apps/api/src/modules/catalog/catalog.dto.ts` and repeated below.

Conventions

- Money is integer **paise**; GST rates are basis points (`1800` = 18%). Dates are ISO strings.
- Errors use the standard body `{ statusCode, code, message, details? }`. Branch on `code`.
- Validation failures return `400 VALIDATION_FAILED`.
- Paginated lists return `Paginated<T>` = `{ items, total, page, pageSize, totalPages }`.
  Unless stated otherwise, `page` defaults to 1 and `pageSize` to 20 (max 100).
- Mutations need the CSRF header when called with the web cookie session (see the auth docs).
- "Public" means that a product is `ACTIVE`, not soft-deleted, and its seller is `APPROVED`.
  DRAFT, PENDING_REVIEW, REJECTED and ARCHIVED products, and every product of a seller that is not
  APPROVED (pending, rejected or suspended), never appear in any public endpoint.

## Catalog error codes

| code | HTTP | meaning |
|---|---|---|
| `NOT_FOUND` | 404 | Unknown resource, a resource owned by someone else, or a product that is not public |
| `CATEGORY_NOT_EMPTY` | 409 | The category still has products, sub-categories or commission rules (`details: { products, children, commissionRules }`) |
| `CATEGORY_INVALID_PARENT` | 400 | Unknown parent, moving a category under itself or its own descendant, or the tree would get too deep |
| `BRAND_IN_USE` | 409 | The brand is referenced by products |
| `SLUG_TAKEN` | 409 | A category or brand slug or name is already used |
| `SKU_TAKEN` | 409 | One or more SKUs belong to another product (`details.skus`) |
| `INVALID_IMAGE` | 400 | The image URL is not one of our storage public URLs, or `variantSku` matches no variant |
| `INVALID_CATEGORY` | 400 | `categoryId` is unknown or inactive |
| `INVALID_BRAND` | 400 | `brandId` is unknown or inactive |
| `INVALID_VARIANTS` | 400 | Variant payload problem: unknown variant id, duplicate SKU, no active variant, and similar |
| `PRODUCT_ARCHIVED` | 409 | The product is archived and can't be edited or featured |
| `INVALID_STATUS_TRANSITION` | 409 | The product's status doesn't allow this action (for example approving a DRAFT) |
| `SELLER_NOT_APPROVED` | 403 | Seller endpoints: the caller's seller account is not APPROVED |
| `FORBIDDEN` | 403 | Admin endpoints: a permission is missing; seller endpoints: the caller has no seller account |

---

## Public storefront

All endpoints in this section are `@Public()`. A session is optional.

### GET /categories

The full active category tree. Response: `CategoryNode[]`, made of root categories with nested `children`,
ordered by `sortOrder` and then name. `productCount` is the number of **public** products in the
category **and all of its descendants**. Inactive categories, and every descendant of an inactive category,
are left out. The tree is cached in Redis for 10 minutes and invalidated when any category, brand or
product changes, or when a seller's status changes.

### GET /categories/:slug

Response: `CategoryDetail`. `breadcrumbs` runs from the root down to and including the category,
as `{ name, slug }[]`. `children` lists the **direct** active sub-categories.
404 `NOT_FOUND` when the category or any of its ancestors is inactive.

### GET /brands

Query: `featured=true|false` (optional). Response: `BrandSummary[]` of the active brands, sorted by name.
With `featured=true`, only featured brands are returned.

### GET /brands/:slug

Response: `BrandDetail`.

```ts
interface BrandDetail extends BrandSummary {
  description: string | null;
  isFeatured: boolean;
  productCount: number; // publicly visible products of this brand
}
```

404 when the brand is unknown or inactive.

### GET /products (search and listing)

Query (`productSearchSchema`, parsed robustly):

| param | type | notes |
|---|---|---|
| `q` | string ≤120 | Full-text query using websearch syntax: `"exact phrase"`, `-exclude`, `or`. Every word is also prefix-matched, so `iph` finds "iPhone". When full-text search finds nothing, a pg_trgm similarity fallback handles typos. Input made only of symbols is treated as no query. |
| `category` | slug | Includes the category's **whole subtree**. An unknown slug returns no items. |
| `brand` | slug(s) | `brand=a,b` or `brand=a&brand=b` (OR) |
| `minPrice` / `maxPrice` | int paise | Applied to the listing price (`minPricePaise`) |
| `rating` | 0–5 | `ratingAvg >= rating` |
| `discount` | 0–90 | `discountPercent >= discount` |
| `inStock` | `true`/`false`/`1`/`0` | `true` keeps only products with stock |
| `color` / `size` | value(s) | Comma-separated or repeated. Case-insensitive. Matches if **any active variant** has the value. |
| `seller` | store slug | Limits results to one store |
| `sort` | `relevance` (default) \| `popular` \| `price_asc` \| `price_desc` \| `newest` \| `rating` \| `discount` | `relevance` uses ts_rank, with title > brand/keywords > description, and falls back to popularity when there is no `q`. `popular` sorts by `soldCount`. |
| `page` | int ≥1 (max 1000) | default 1 |
| `pageSize` | 1–100 | default 24 |

Response: `SearchResult`.

- `items: ProductCard[]`, plus `total`, `page`, `pageSize` and `totalPages`.
- `facets: SearchFacets` is computed for the current query and filters:
  - `categories` gives the count for each direct category of the matched products (at most 30).
  - `brands` is **disjunctive**: it ignores the `brand` filter, so the UI can offer more brands to OR in.
  - `colors` and `sizes` give values from active variants of the matched products (case variants are
    merged). Each facet ignores its own filter.
  - `price: { minPaise, maxPaise }` is the price range of the matched products. It ignores the price filter.
- `didYouMean: string | null` is a spelling correction from pg_trgm similarity. It is set when a `q` was
  given and there are fewer than 5 results.

### GET /products/suggest?q=

Autocomplete. `q` is 1–60 characters. Results are cached for 60 seconds. Response:

```ts
interface SearchSuggestions {
  products: { id: string; title: string; slug: string; imageUrl: string | null }[]; // ≤ 6
  categories: { name: string; slug: string }[];                                     // ≤ 3
  brands: { name: string; slug: string; logoUrl: string | null }[];                 // ≤ 3
}
```

### GET /products/by-ids?ids=a,b,c

Product cards for the given ids, comma-separated, at most 50 (more is a 400). The response is `ProductCard[]`
in the **requested order**. Unknown and non-public ids are skipped silently. Use this for a guest's
recently-viewed list.

### GET /products/:slug

Response: `ProductDetail`, exactly as defined in `types.ts`.

- `variants` lists the active variants. `availableQty` is capped at `LIMITS.maxQtyPerLine`.
  `discountPercent` and `inStock` are given per variant.
- `options`: `[{ name: 'color', values: [{ value, hex }] }, { name: 'size', values: [{ value }] }]`.
  An option is present only when at least one variant has it.
- `images` includes variant-specific images, which have `variantId` set.
- `category.breadcrumbs` runs from the root to the product's category.
- `seller` is `{ id, storeName, slug, ratingAvg, joinedAt }`.
- `ratingBreakdown` counts **APPROVED** reviews per star: `{ '1': n, …, '5': n }`.

Side effects: `Product.viewCount` is incremented. A signed-in caller with `personalizationEnabled`
gets their `ProductView` row upserted, with `count + 1` and `viewedAt = now`.
404 `NOT_FOUND` when the product is unknown or not public.

### GET /products/:slug/related

Query: `limit` 1–24 (default 12). Response: `ProductCard[]`. Products in the same category come first
(best sellers first), then products of the same brand. The product itself is never included, and only
public products are returned. 404 if the product is not public.

### GET /stores/:slug

Response: `SellerPublicProfile`. Only APPROVED sellers are returned; anything else is 404.
`productCount` is the number of public products. The response is cached for 5 minutes and invalidated
when the seller's status changes.

### GET /stores/:slug/products

The same query parameters and response (`SearchResult`) as `GET /products`, limited to the store.
404 when the store is not APPROVED.

### GET /sitemap/products

Query: `page` (default 1) and `pageSize` (1–5000, default 1000). Response: `Paginated<SitemapEntry>`
of public products.

```ts
interface SitemapEntry { slug: string; updatedAt: ISODate }
```

### GET /sitemap/categories

Response: `SitemapEntry[]` of active categories whose ancestors are all active.

### GET /me/recently-viewed  (session required)

Response: `ProductCard[]`, newest view first, at most 20 items, public products only. The list is
empty when the user has `personalizationEnabled = false`. Without a session the endpoint returns 401.

---

## Seller panel

Every endpoint needs a session and `@RequireSeller()`. The caller must own an **APPROVED** seller account;
otherwise the response is 403 `SELLER_NOT_APPROVED` (or 403 when the caller has no seller account). All
queries are scoped to the caller's seller id. Another seller's products or variants return **404**.
Every mutation is written to the audit log (`catalog.product.*` and `catalog.variant.*`).

### Shapes

```ts
interface ManagedVariantView {
  id: string; sku: string; title: string | null;
  color: string | null; colorHex: string | null; size: string | null;
  attributes: Record<string, string>;
  pricePaise: number; mrpPaise: number; weightGrams: number;
  isDefault: boolean; isActive: boolean; position: number;
  stock: number; lowStockThreshold: number; isLowStock: boolean;
}
interface ManagedImageView { id: string; url: string; alt: string | null; position: number; variantId: string | null; variantSku: string | null }
interface ManagedProductListItem {
  id: string; title: string; slug: string;
  status: 'DRAFT' | 'PENDING_REVIEW' | 'ACTIVE' | 'REJECTED' | 'ARCHIVED';
  rejectionReason: string | null; isFeatured: boolean;
  category: { id; name; slug }; brand: { id; name; slug } | null;
  seller: { id; storeName; slug; status: SellerStatus };
  imageUrl: string | null;
  minPricePaise: number; mrpPaise: number; discountPercent: number; totalStock: number;
  soldCount: number; viewCount: number; ratingAvg: number; ratingCount: number;
  publishedAt: ISODate | null; createdAt: ISODate; updatedAt: ISODate;
  variants: ManagedVariantView[];           // all variants, including inactive ones
}
interface ManagedProductDetail extends ManagedProductListItem {
  description: string; highlights: string[]; specifications: SpecGroup[];
  hsnCode: string; gstRateBps: number; countryOfOrigin: string;
  manufacturerDetails: string | null; warranty: string | null;
  isCodAvailable: boolean; isReturnable: boolean; returnWindowDays: number;
  tags: string[]; searchKeywords: string[];
  metaTitle: string | null; metaDescription: string | null;
  images: ManagedImageView[];
}
```

### GET /seller/products

Query: `page`, `pageSize`, `status?` (one product status), and `q?`, which matches the title, slug, an exact
id or a SKU. ARCHIVED products are hidden unless `status=ARCHIVED`.
Response: `Paginated<ManagedProductListItem>`, most recently updated first.

### GET /seller/products/:id

Response: `ManagedProductDetail`. 404 when the product isn't yours.

### POST /seller/products

Body: `productUpsertSchema` (from `@rshub/shared`) plus an optional `saveAsDraft: boolean`.

- `title` (5–200), `description` (20–20000), `categoryId` (an **active** category), `brandId?` (an active brand)
- `hsnCode` and `gstRateBps` are **required**. They don't default from the category.
- `highlights[]`, `specifications: SpecGroup[]`, `countryOfOrigin` (default "India"), `manufacturerDetails?`,
  `warranty?`, `isCodAvailable` (default true), `isReturnable` (default true), `returnWindowDays` (0–30, default 7),
  `tags[]`, `searchKeywords[]`, `metaTitle?`, `metaDescription?`
- `images` (1–10): `{ url, alt?, variantSku? }`. Each `url` must start with our storage public URL prefix,
  which means it must come from `POST /uploads/images`. `variantSku` attaches the image to the variant
  with that SKU in the same payload.
- `variants` (1–100): `{ sku, title?, color?, colorHex?, size?, attributes?, pricePaise (≥100), mrpPaise (≥price),
  stock, lowStockThreshold?, weightGrams?, isDefault?, isActive? }`. SKUs must be unique across the platform.

The response is `201` with `ManagedProductDetail`. The status is `DRAFT` when `saveAsDraft` is true and
`PENDING_REVIEW` otherwise; admins with `catalog.moderate` are notified. The slug is `slugify(title)` plus a
short random suffix. Variants, `Inventory` rows holding the initial stock, `InventoryLog INITIAL` entries and
images are created in one transaction, and then the listing fields (min price, MRP, discount, total stock)
are recomputed.
Errors: `INVALID_CATEGORY`, `INVALID_BRAND`, `INVALID_IMAGE`, `INVALID_VARIANTS`, `SKU_TAKEN` and `VALIDATION_FAILED`.

### PATCH /seller/products/:id

Body: every `productUpsertSchema` field is optional. Fields you leave out are unchanged, and no defaults
are applied.

- `variants`, when given, is a **full upsert**. Each entry is matched to an existing variant by `id`, or else
  by `sku`. A matched variant is updated; renaming its SKU is allowed when you match by `id`. An entry that
  doesn't match is created, together with its Inventory row and an INITIAL log. An existing variant that is
  missing from the list is **deactivated**, never deleted. For an existing variant whose `stock` differs from
  its current stock, the stock is applied after the product edit commits, through `InventoryService.adjust`
  as an **absolute set**. It is logged as `ADJUSTMENT` with the note "Updated from product edit" and audited as
  `catalog.variant.stock_adjust`.
  **Client note:** because `stock` is an absolute value, a stale form overwrites units sold since the form
  was loaded. Re-read the product just before saving, or change prices with
  `PATCH /seller/variants/:variantId/price` and stock with `PATCH /seller/variants/:variantId/stock` (`delta`).
- `images`, when given, replaces the image list. URLs that are already on the product stay valid; new
  URLs must be storage URLs.
- **Re-review rule:** if a **seller** edits an `ACTIVE` product and the title, description, highlights,
  specifications, category, brand or images change, or an active variant is added, re-activated, or has its
  title, SKU, colour, colour hex, size or attributes changed, the product goes back to `PENDING_REVIEW` and
  moderators are notified. Edits that only touch prices, stock, low-stock thresholds, weight, deactivating
  variants, HSN/GST, COD/returns, warranty, tags, search keywords or SEO fields keep the product live.
  DRAFT, PENDING_REVIEW and REJECTED products keep their status.

Response: `ManagedProductDetail`. Errors: 404, 409 `PRODUCT_ARCHIVED`, plus the errors listed for create.

### POST /seller/products/:id/submit

Moves the product from `DRAFT` or `REJECTED` to `PENDING_REVIEW` and clears `rejectionReason`.
Response: `200 ManagedProductDetail`. Any other status returns 409 `INVALID_STATUS_TRANSITION`.

### DELETE /seller/products/:id

A soft delete: the status becomes `ARCHIVED` and `isFeatured` is set to false. The product stays
referenced by past orders. The request is idempotent and returns `204`. Archived products can't be edited.

### PATCH /seller/variants/:variantId/stock

Body: `{ mode: 'set', value: 0..1000000, note? }` or `{ mode: 'delta', value: -1000000..1000000, note? }`.
The change goes through `InventoryService.adjust`. A positive delta is logged as `RESTOCK`; everything
else is logged as `ADJUSTMENT`. Stock **can never go below 0**: a result below 0 returns
400 `VALIDATION_FAILED` and changes nothing. This edit never sends the product back to review.

Response: `StockAdjustResult` = `{ variantId, stock, totalStock }`, where `totalStock` is the product total.

### PATCH /seller/variants/:variantId/price

Body: `{ pricePaise (≥100), mrpPaise (≥ pricePaise) }`. The product's listing fields are recomputed.
The product is never sent back to review. Response: `ManagedVariantView`. Archived products return 409 `PRODUCT_ARCHIVED`.

### GET /seller/inventory

Query: `page`, `pageSize`, `q?` (SKU or product title) and `lowStockOnly?`. The list holds the caller's
variants, active ones only, of non-archived products. Variants with `stock <= lowStockThreshold`
(default 5) come **first**, ordered by stock ascending.

```ts
interface InventoryItemView {
  variantId: string; sku: string; variantTitle: string | null; color: string | null; size: string | null;
  isActive: boolean; pricePaise: number; mrpPaise: number;
  stock: number; lowStockThreshold: number; isLowStock: boolean;
  product: { id; title; slug; status; imageUrl: string | null };
  seller: { id; storeName; slug };
}
```

Response: `Paginated<InventoryItemView>`.

### GET /seller/inventory/logs

Query: `page`, `pageSize` and `variantId?`. A variant that belongs to another seller returns 404.
Response: `Paginated<InventoryLogView>`, newest first.

```ts
interface InventoryLogView {
  id: string; variantId: string; sku: string; delta: number; stockAfter: number;
  reason: 'INITIAL' | 'RESTOCK' | 'ADJUSTMENT' | 'ORDER' | 'ORDER_CANCELLED' | 'ORDER_EXPIRED' | 'RETURN';
  referenceId: string | null; note: string | null; createdAt: ISODate;
}
```

---

## Admin

Every endpoint needs a staff session with the listed permission (otherwise 403). Every mutation is
audit-logged (`catalog.product.*`, `catalog.category.*`, `catalog.brand.*`, `catalog.variant.*`).

### Products

| method | path | permission | body / query | response |
|---|---|---|---|---|
| GET | `/admin/products` | `catalog.read` | `page, pageSize, status?, q?, sellerId?, categoryId?` (includes the subtree), `featured?` | `Paginated<ManagedProductListItem>`. With `status=PENDING_REVIEW` the queue is first-in-first-out (oldest update first); otherwise the newest come first. |
| GET | `/admin/products/:id` | `catalog.read` | – | `ManagedProductDetail` |
| PATCH | `/admin/products/:id` | `catalog.manage` | same as the seller PATCH | `ManagedProductDetail`. Admin edits **never** send a product back to review. |
| POST | `/admin/products/:id/approve` | `catalog.moderate` | – | `ManagedProductDetail`. Moves `PENDING_REVIEW` to `ACTIVE` and sets `publishedAt` the first time. The seller is notified. |
| POST | `/admin/products/:id/reject` | `catalog.moderate` | `{ reason: string (5–500) }` | `ManagedProductDetail`. Moves `PENDING_REVIEW` or `ACTIVE` to `REJECTED` and stores `rejectionReason`. The seller is notified. |
| POST | `/admin/products/:id/feature` | `catalog.manage` | `{ isFeatured: boolean }` | `ManagedProductDetail`. 409 `PRODUCT_ARCHIVED` when featuring an archived product. |
| POST | `/admin/products/:id/archive` | `catalog.manage` | – | `ManagedProductDetail` (status `ARCHIVED`). The seller is notified. |

Wrong source statuses return 409 `INVALID_STATUS_TRANSITION`. Every status change emits the
`product.changed` domain event.

### Categories (`catalog.manage`)

```ts
interface AdminCategoryView {
  id: string; name: string; slug: string; parentId: string | null;
  path: string;            // materialised path of ids, e.g. "rootId/childId"
  depth: number;           // 0 = root
  description: string | null; imageUrl: string | null;
  gstRateBps: number; hsnCode: string | null; sortOrder: number; isActive: boolean;
  metaTitle: string | null; metaDescription: string | null;
  productCount: number;        // products (any status) directly in this category; must be 0 to delete
  publicProductCount: number;  // public products in this category and all descendants
  childCount: number;
  createdAt: ISODate; updatedAt: ISODate;
}
```

| method | path | body | response |
|---|---|---|---|
| GET | `/admin/categories` | – | `AdminCategoryView[]`, a flat list in tree order (depth-first, `sortOrder`) that includes inactive categories |
| GET | `/admin/categories/:id` | – | `AdminCategoryView` |
| POST | `/admin/categories` | `categoryUpsertSchema`: `{ name, slug?, parentId?, description?, imageUrl?, gstRateBps=1800, hsnCode?, sortOrder=0, isActive=true, metaTitle?, metaDescription? }`. `slug` defaults to `slugify(name)`. | `201 AdminCategoryView`. `path` and `depth` are computed from the parent. |
| PATCH | `/admin/categories/:id` | Any subset of the create fields. `parentId: null` moves the category to the root. | `AdminCategoryView`. Re-parenting rewrites `path` and `depth` for the **whole subtree** in one transaction. |
| DELETE | `/admin/categories/:id` | – | `204`. Returns 409 `CATEGORY_NOT_EMPTY` while the category has products, children or commission rules. |

Re-parenting under the category itself or one of its descendants, or under an unknown parent, returns
400 `CATEGORY_INVALID_PARENT`. A duplicate slug returns 409 `SLUG_TAKEN`. Every change invalidates the
public catalog caches.

### Brands (`catalog.manage`)

```ts
interface AdminBrandView {
  id: string; name: string; slug: string; logoUrl: string | null; description: string | null;
  isFeatured: boolean; isActive: boolean;
  productCount: number; // products (any status) referencing the brand; must be 0 to delete
  createdAt: ISODate; updatedAt: ISODate;
}
```

| method | path | body / query | response |
|---|---|---|---|
| GET | `/admin/brands` | `page, pageSize (≤200, default 50), q?` | `Paginated<AdminBrandView>` |
| GET | `/admin/brands/:id` | – | `AdminBrandView` |
| POST | `/admin/brands` | `brandUpsertSchema`: `{ name, slug?, logoUrl?, description?, isFeatured=false, isActive=true }` | `201 AdminBrandView` |
| PATCH | `/admin/brands/:id` | Any subset of the create fields | `AdminBrandView`. Renaming a brand refreshes the search vectors of its products. |
| DELETE | `/admin/brands/:id` | – | `204`. Returns 409 `BRAND_IN_USE` while products reference the brand. |

A duplicate name or slug returns 409 `SLUG_TAKEN`.

### Inventory (`inventory.manage`)

| method | path | body / query | response |
|---|---|---|---|
| GET | `/admin/inventory/low-stock` | `page, pageSize, q?, sellerId?` | `Paginated<InventoryItemView>`. Low-stock variants across all sellers, lowest stock first. |
| GET | `/admin/inventory/logs` | `page, pageSize, variantId?` | `Paginated<InventoryLogView>` |
| PATCH | `/admin/variants/:variantId/stock` | Same body as the seller stock endpoint | `StockAdjustResult`. Stock never goes negative (400 `VALIDATION_FAILED`). |

---

## Events and caching

- The module emits `product.changed` with `{ productId, sellerId, change }` after every commit that changes
  a product. `change` is one of `created`, `updated`, `approved`, `rejected`, `archived` or `stock`.
- The module subscribes to `product.changed` (except `stock`) and to `seller.status_changed`. Either event
  drops every `catalog:*` Redis key: the category tree, category and brand pages, store profiles and
  autocomplete results.
