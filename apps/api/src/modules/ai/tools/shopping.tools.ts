import { Injectable } from '@nestjs/common';
import { LIMITS, rupeesToPaise, slugify, type ProductCard } from '@rshub/shared';
import { z } from 'zod';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { SettingsService } from '../../../common/settings/settings.service.js';
import type { Prisma } from '../../../generated/prisma/client.js';
import { productCardSelect, publicProductWhere, toProductCard } from '../../catalog/product-card.js';
import { money, truncateText } from '../ai-format.js';
import { type AgentTool, defineTool, ToolError } from '../agent/agent-tool.js';
import { searchProductIds } from './product-search.js';
import { type AssistantContext, UNTRUSTED_NOTE } from './tool-context.js';

const SORTS = ['relevance', 'popular', 'rating', 'price_asc', 'price_desc', 'newest', 'discount'] as const;

const searchSchema = z.object({
  query: z.string().trim().min(1).max(120).optional().describe('Short keywords, e.g. "wireless headphones" or "laptop". Leave out words like "best" or "cheap".'),
  categorySlug: z.string().trim().min(1).max(80).optional().describe('Category slug from list_categories, e.g. "mobiles" or "laptops". Includes sub-categories.'),
  brand: z.string().trim().min(1).max(80).optional().describe('Brand name or slug, e.g. "Samsung".'),
  minPriceRupees: z.number().min(0).max(10_000_000).optional().describe('Minimum price in rupees.'),
  maxPriceRupees: z.number().min(0).max(10_000_000).optional().describe('Maximum price in rupees, e.g. 15000 for "under ₹15,000".'),
  minRating: z.number().min(0).max(5).optional().describe('Minimum average rating (0–5).'),
  sort: z.enum(SORTS).optional().describe('relevance (default with a query), popular (default without), rating, price_asc, price_desc, newest, discount.'),
  limit: z.number().int().min(1).max(10).default(6).describe('How many products to return (max 10).'),
});

const detailsSchema = z.object({
  slug: z.string().trim().min(1).max(120).describe('Product slug from search results.'),
});

const compareSchema = z.object({
  slugs: z.array(z.string().trim().min(1).max(120)).min(2).max(4).describe('2 to 4 product slugs from search results.'),
});

const listCategoriesSchema = z.object({});

const detailSelect = {
  ...productCardSelect,
  description: true,
  highlights: true,
  specifications: true,
  warranty: true,
  isReturnable: true,
  returnWindowDays: true,
  countryOfOrigin: true,
  category: { select: { name: true, slug: true } },
  seller: { select: { storeName: true, ratingAvg: true } },
  variants: {
    where: { isActive: true },
    orderBy: [{ isDefault: 'desc' }, { pricePaise: 'asc' }],
    select: {
      id: true, sku: true, title: true, color: true, size: true, attributes: true,
      pricePaise: true, mrpPaise: true, isDefault: true, inventory: { select: { stock: true } },
    },
  },
} satisfies Prisma.ProductSelect;

type DetailRow = Prisma.ProductGetPayload<{ select: typeof detailSelect }>;

interface SpecItem { label: string; value: string }

function parseSpecs(raw: unknown): { group: string; items: SpecItem[] }[] {
  if (!Array.isArray(raw)) return [];
  const out: { group: string; items: SpecItem[] }[] = [];
  for (const g of raw) {
    if (!g || typeof g !== 'object') continue;
    const group = String((g as { group?: unknown }).group ?? '').slice(0, 80);
    const itemsRaw = (g as { items?: unknown }).items;
    const items = Array.isArray(itemsRaw)
      ? itemsRaw
          .filter((i): i is { label: unknown; value: unknown } => !!i && typeof i === 'object')
          .map((i) => ({ label: String(i.label ?? '').slice(0, 80), value: truncateText(String(i.value ?? ''), 200) }))
          .filter((i) => i.label && i.value)
      : [];
    if (items.length) out.push({ group, items: items.slice(0, 25) });
  }
  return out.slice(0, 12);
}

function cardSummary(card: ProductCard, extra: { category?: string; highlights?: string[]; minPricePaise?: number }) {
  return {
    slug: card.slug,
    title: card.title,
    brand: card.brand?.name ?? null,
    category: extra.category ?? null,
    price: money(card.pricePaise),
    ...(extra.minPricePaise !== undefined && extra.minPricePaise < card.pricePaise ? { otherVariantsFrom: money(extra.minPricePaise) } : {}),
    mrp: money(card.mrpPaise),
    discountPercent: card.discountPercent,
    rating: { average: card.ratingAvg, count: card.ratingCount },
    inStock: card.inStock,
    cashOnDelivery: card.isCodAvailable,
    freeDelivery: card.freeDelivery,
    deliveryEstimate: card.deliveryEstimate,
    ...(extra.highlights?.length ? { untrusted: { highlights: extra.highlights.slice(0, 3).map((h) => truncateText(h, 120)) } } : {}),
  };
}

/** Shopping assistant tools: catalogue search, product details, comparison and categories. */
@Injectable()
export class ShoppingTools {
  readonly tools: AgentTool<AssistantContext>[];

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {
    this.tools = [
      defineTool<AssistantContext, typeof searchSchema>({
        name: 'search_products',
        description:
          'Search the live RSHUB catalogue (in-stock products only) by keywords and/or filters. Returns current prices, ratings and delivery info. Use for discovery requests such as "best mobile under ₹15,000", "laptop for students" or "gift under ₹1,000".',
        schema: searchSchema,
        execute: (input) => this.search(input),
      }),
      defineTool<AssistantContext, typeof detailsSchema>({
        name: 'get_product_details',
        description: 'Full details of one product by slug: live price, variants with stock, specifications, warranty, return policy, seller and recent reviews.',
        schema: detailsSchema,
        execute: (input) => this.details(input.slug),
      }),
      defineTool<AssistantContext, typeof compareSchema>({
        name: 'compare_products',
        description: 'Side-by-side comparison of 2–4 products by slug: price, discount, rating, stock, key specifications and warranty.',
        schema: compareSchema,
        execute: (input) => this.compare(input.slugs),
      }),
      defineTool<AssistantContext, typeof listCategoriesSchema>({
        name: 'list_categories',
        description: 'The RSHUB category tree with slugs and the number of products in each. Use it to pick a categorySlug for search_products.',
        schema: listCategoriesSchema,
        execute: () => this.categories(),
      }),
    ];
  }

  private async freeShippingThreshold(): Promise<number> {
    return (await this.settings.pricingSettings()).freeShippingThresholdPaise;
  }

  async search(input: z.output<typeof searchSchema>) {
    const where: Prisma.ProductWhereInput = { ...publicProductWhere, totalStock: { gt: 0 } };
    const and: Prisma.ProductWhereInput[] = [];
    let categoryName: string | null = null;

    if (input.categorySlug) {
      const cat = await this.prisma.category.findFirst({ where: { slug: input.categorySlug, isActive: true }, select: { id: true, path: true, name: true } });
      if (!cat) throw new ToolError(`Unknown category "${input.categorySlug}". Call list_categories to see valid slugs.`);
      categoryName = cat.name;
      and.push({ category: { OR: [{ id: cat.id }, { path: { startsWith: `${cat.path}/` } }] } });
    }
    if (input.brand) {
      const b = input.brand;
      and.push({ brand: { OR: [{ slug: slugify(b) }, { name: { equals: b, mode: 'insensitive' } }] } });
    }
    const price: Prisma.IntFilter = {};
    if (input.minPriceRupees !== undefined) price.gte = rupeesToPaise(input.minPriceRupees);
    if (input.maxPriceRupees !== undefined) price.lte = rupeesToPaise(input.maxPriceRupees);
    if (price.gte !== undefined || price.lte !== undefined) and.push({ minPricePaise: price });
    if (input.minRating !== undefined) and.push({ ratingAvg: { gte: input.minRating } });

    let rankById: Map<string, number> | null = null;
    if (input.query) {
      const ranked = await searchProductIds(this.prisma, input.query);
      rankById = new Map(ranked.map((r) => [r.id, Number(r.rank)]));
      and.push({ id: { in: [...rankById.keys()] } });
    }
    if (and.length) where.AND = and;

    const sort = input.sort ?? (input.query ? 'relevance' : 'popular');
    const orderBy: Prisma.ProductOrderByWithRelationInput[] =
      sort === 'price_asc' ? [{ minPricePaise: 'asc' }]
        : sort === 'price_desc' ? [{ minPricePaise: 'desc' }]
          : sort === 'rating' ? [{ ratingAvg: 'desc' }, { ratingCount: 'desc' }]
            : sort === 'newest' ? [{ publishedAt: 'desc' }]
              : sort === 'discount' ? [{ discountPercent: 'desc' }]
                : [{ soldCount: 'desc' }, { ratingAvg: 'desc' }];

    const select = { ...productCardSelect, highlights: true, category: { select: { name: true } } } satisfies Prisma.ProductSelect;
    const useRank = sort === 'relevance' && rankById !== null;
    const [rowsRaw, total] = await Promise.all([
      this.prisma.product.findMany({ where, select, orderBy: [...orderBy, { id: 'asc' }], take: useRank ? 300 : input.limit }),
      this.prisma.product.count({ where }),
    ]);
    const rows = useRank
      ? [...rowsRaw].sort((a, b) => (rankById!.get(b.id) ?? 0) - (rankById!.get(a.id) ?? 0) || b.soldCount - a.soldCount).slice(0, input.limit)
      : rowsRaw;

    const threshold = await this.freeShippingThreshold();
    const products = rows.map((r) => cardSummary(toProductCard(r, { freeShippingThresholdPaise: threshold }), {
      category: r.category.name, highlights: r.highlights, minPricePaise: r.minPricePaise,
    }));
    return {
      data: {
        appliedFilters: { ...input, sort, ...(categoryName ? { categoryName } : {}) },
        totalMatches: total,
        returned: products.length,
        products,
        ...(products.length === 0
          ? { hint: 'No in-stock products matched. Try fewer or broader keywords, a higher budget, or a different category.' }
          : { note: UNTRUSTED_NOTE }),
      },
      effects: { productIds: rows.map((r) => r.id) },
    };
  }

  private async loadDetailRows(slugs: string[]): Promise<DetailRow[]> {
    return this.prisma.product.findMany({ where: { ...publicProductWhere, slug: { in: slugs } }, select: detailSelect });
  }

  async details(slug: string) {
    const [row] = await this.loadDetailRows([slug]);
    if (!row) throw new ToolError(`No product with slug "${slug}" is currently available. Use search_products to find valid slugs.`);
    const threshold = await this.freeShippingThreshold();
    const card = toProductCard(row, { freeShippingThresholdPaise: threshold });
    const reviews = await this.prisma.review.findMany({
      where: { productId: row.id, status: 'APPROVED' },
      orderBy: [{ helpfulCount: 'desc' }, { createdAt: 'desc' }],
      take: 3,
      select: { rating: true, title: true, body: true },
    });
    return {
      data: {
        ...cardSummary(card, { category: row.category.name, minPricePaise: row.minPricePaise }),
        categorySlug: row.category.slug,
        seller: { storeName: row.seller.storeName, rating: row.seller.ratingAvg },
        warranty: row.warranty,
        countryOfOrigin: row.countryOfOrigin,
        returns: row.isReturnable ? `Returnable within ${row.returnWindowDays} days of delivery` : 'Not returnable',
        variants: row.variants.map((v) => {
          const stock = v.inventory?.stock ?? 0;
          return {
            sku: v.sku,
            name: [v.title, v.color, v.size, ...Object.values((v.attributes as Record<string, unknown>) ?? {}).map(String)].filter(Boolean).join(' / ') || 'Standard',
            price: money(v.pricePaise),
            mrp: money(Math.max(v.mrpPaise, v.pricePaise)),
            inStock: stock > 0,
            availableQty: Math.min(Math.max(stock, 0), LIMITS.maxQtyPerLine),
            isDefault: v.isDefault,
          };
        }),
        untrusted: {
          description: truncateText(row.description, 1200),
          highlights: row.highlights.slice(0, 8).map((h) => truncateText(h, 160)),
          specifications: parseSpecs(row.specifications),
          recentReviews: reviews.map((r) => ({ rating: r.rating, title: r.title ? truncateText(r.title, 100) : null, text: truncateText(r.body, 300) })),
        },
        note: UNTRUSTED_NOTE,
      },
      effects: { focusProductIds: [row.id] },
    };
  }

  async compare(slugs: string[]) {
    const unique = [...new Set(slugs)];
    const rows = await this.loadDetailRows(unique);
    const bySlug = new Map(rows.map((r) => [r.slug, r]));
    const found = unique.map((s) => bySlug.get(s)).filter((r): r is DetailRow => !!r);
    if (found.length < 2) {
      throw new ToolError(`Need at least two available products to compare; found ${found.length}. Missing: ${unique.filter((s) => !bySlug.has(s)).join(', ') || 'none'}.`);
    }
    const threshold = await this.freeShippingThreshold();
    return {
      data: {
        products: found.map((row) => {
          const card = toProductCard(row, { freeShippingThresholdPaise: threshold });
          const keySpecs: Record<string, string> = {};
          for (const g of parseSpecs(row.specifications)) {
            for (const item of g.items) {
              if (Object.keys(keySpecs).length >= 15) break;
              keySpecs[item.label] ??= item.value;
            }
          }
          return {
            ...cardSummary(card, { category: row.category.name, minPricePaise: row.minPricePaise }),
            warranty: row.warranty,
            returns: row.isReturnable ? `${row.returnWindowDays}-day return` : 'Not returnable',
            variantsInStock: row.variants.filter((v) => (v.inventory?.stock ?? 0) > 0).length,
            untrusted: { keySpecs, highlights: row.highlights.slice(0, 4).map((h) => truncateText(h, 120)) },
          };
        }),
        notFound: unique.filter((s) => !bySlug.has(s)),
        note: UNTRUSTED_NOTE,
      },
      effects: { focusProductIds: found.map((r) => r.id) },
    };
  }

  async categories() {
    const [cats, counts] = await Promise.all([
      this.prisma.category.findMany({
        where: { isActive: true },
        orderBy: [{ depth: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, slug: true, parentId: true, path: true },
      }),
      this.prisma.$queryRaw<{ categoryId: string; n: number }[]>`
        SELECT p."categoryId", count(*)::int AS n
        FROM "Product" p JOIN "Seller" s ON s."id" = p."sellerId"
        WHERE p."status" = 'ACTIVE' AND p."deletedAt" IS NULL AND s."status" = 'APPROVED' AND p."totalStock" > 0
        GROUP BY p."categoryId"`,
    ]);
    const direct = new Map(counts.map((c) => [c.categoryId, Number(c.n)]));
    const total = new Map<string, number>();
    for (const c of cats) {
      const n = direct.get(c.id) ?? 0;
      for (const ancestorId of c.path.split('/').filter(Boolean)) total.set(ancestorId, (total.get(ancestorId) ?? 0) + n);
    }
    interface Node { name: string; slug: string; productCount: number; children: Node[] }
    const nodes = new Map<string, Node>();
    for (const c of cats) nodes.set(c.id, { name: c.name, slug: c.slug, productCount: total.get(c.id) ?? 0, children: [] });
    const roots: Node[] = [];
    for (const c of cats) {
      const node = nodes.get(c.id)!;
      const parent = c.parentId ? nodes.get(c.parentId) : undefined;
      if (parent) parent.children.push(node);
      else roots.push(node);
    }
    return { data: { categories: roots } };
  }
}
