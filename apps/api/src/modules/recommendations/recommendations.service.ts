import { Injectable } from '@nestjs/common';
import type { ProductCard } from '@rshub/shared';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { AppException } from '../../common/errors/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { RedisService } from '../../common/redis/redis.service.js';
import { SettingsService } from '../../common/settings/settings.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { productCardSelect, publicProductWhere, toProductCard } from '../catalog/product-card.js';
import {
  type AffinitySignal,
  buildAffinity,
  diversifyByBrand,
  HALF_LIFE_DAYS,
  normaliseCounts,
  personalScore,
  popularScore,
  rank,
  type RankCandidate,
  recencyWeight,
  SIGNAL_WEIGHTS,
  similarScore,
  topKeys,
  viewWeight,
} from './recommendation-scoring.js';
import type { RecommendationList, RecommendationStrategy } from './recommendations.dto.js';

/** Results are cached as product ids (cards are re-read live on every request). */
const CACHE_TTL_SECONDS = 600;
const MAX_PER_BRAND = 3;
const VIEW_LOOKBACK_DAYS = 90;
/** Orders that never became purchases. */
const NOT_PURCHASED = ['PENDING_PAYMENT', 'PAYMENT_FAILED'] as const;

const rankSelect = {
  id: true,
  categoryId: true,
  brandId: true,
  minPricePaise: true,
  ratingAvg: true,
  ratingCount: true,
  soldCount: true,
} satisfies Prisma.ProductSelect;
type RankRow = Prisma.ProductGetPayload<{ select: typeof rankSelect }>;

function toCandidate(r: RankRow): RankCandidate {
  return { id: r.id, categoryId: r.categoryId, brandId: r.brandId, pricePaise: r.minPricePaise, ratingAvg: r.ratingAvg, ratingCount: r.ratingCount, soldCount: r.soldCount };
}

/** Public, purchasable right now. */
const availableWhere = { ...publicProductWhere, totalStock: { gt: 0 } } satisfies Prisma.ProductWhereInput;

interface CachedIds {
  ids: string[];
  personalized: boolean;
  strategy: RecommendationStrategy;
  computedAt: number;
}

/**
 * Rule-based recommendations (no LLM).
 * Privacy: personal signals (views, wishlist, orders) are only read for a user whose
 * personalizationEnabled is true at request time, and cross-user signals (co-purchase, co-view) only
 * aggregate users who have personalisation enabled.
 */
@Injectable()
export class RecommendationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly settings: SettingsService,
  ) {}

  // ── for you ───────────────────────────────────────────────────────────────
  async forYou(user: AuthUser | null, limit: number, now = new Date()): Promise<RecommendationList> {
    if (user) {
      // re-read consent and freshness from the DB: never trust a cached flag for privacy decisions
      const fresh = await this.prisma.user.findUnique({ where: { id: user.id }, select: { personalizationEnabled: true, updatedAt: true } });
      if (fresh?.personalizationEnabled) {
        const key = `reco:foryou:u:${user.id}:${limit}`;
        const cached = await this.redis.getJson<CachedIds>(key);
        // a consent toggle (or any profile change) bumps User.updatedAt and invalidates the entry
        if (cached && cached.computedAt >= fresh.updatedAt.getTime()) return this.hydrate(cached);
        const computed = await this.computePersonal(user.id, limit, now);
        await this.redis.setJson(key, computed, CACHE_TTL_SECONDS);
        return this.hydrate(computed);
      }
    }
    return this.popularList(limit);
  }

  private async popularList(limit: number): Promise<RecommendationList> {
    const cached = await this.redis.remember<CachedIds>(`reco:popular:${limit}`, CACHE_TTL_SECONDS, async () => ({
      ids: (await this.popularIds(limit, new Set())).map((c) => c.id),
      personalized: false,
      strategy: 'popular',
      computedAt: Date.now(),
    }));
    return this.hydrate(cached);
  }

  /** Popular / top-rated available products, brand-diversified, excluding `exclude`. */
  private async popularIds(limit: number, exclude: Set<string>): Promise<RankCandidate[]> {
    const take = Math.min(200, limit * 6 + exclude.size);
    const [bySales, byRating] = await Promise.all([
      this.prisma.product.findMany({ where: availableWhere, select: rankSelect, orderBy: [{ soldCount: 'desc' }, { ratingAvg: 'desc' }, { id: 'asc' }], take }),
      this.prisma.product.findMany({
        where: { ...availableWhere, ratingCount: { gte: 3 } },
        select: rankSelect,
        orderBy: [{ ratingAvg: 'desc' }, { ratingCount: 'desc' }, { id: 'asc' }],
        take,
      }),
    ]);
    const pool = new Map<string, RankCandidate>();
    for (const r of [...bySales, ...byRating]) if (!exclude.has(r.id)) pool.set(r.id, toCandidate(r));
    const candidates = [...pool.values()];
    const maxSold = Math.max(0, ...candidates.map((c) => c.soldCount));
    return diversifyByBrand(rank(candidates, (c) => popularScore(c, maxSold)), limit, MAX_PER_BRAND, true);
  }

  async computePersonal(userId: string, limit: number, now = new Date()): Promise<CachedIds> {
    const since = new Date(now.getTime() - VIEW_LOOKBACK_DAYS * 86_400_000);
    const purchasedWhere: Prisma.OrderItemWhereInput = { order: { userId, status: { notIn: [...NOT_PURCHASED] } }, status: { not: 'CANCELLED' } };
    const [views, wishlist, purchases, purchased] = await Promise.all([
      this.prisma.productView.findMany({
        where: { userId, viewedAt: { gte: since } },
        orderBy: { viewedAt: 'desc' },
        take: 200,
        select: { productId: true, count: true, viewedAt: true, product: { select: { categoryId: true, brandId: true } } },
      }),
      this.prisma.wishlistItem.findMany({
        where: { wishlist: { userId } },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: { productId: true, createdAt: true, product: { select: { categoryId: true, brandId: true } } },
      }),
      this.prisma.orderItem.findMany({
        where: purchasedWhere,
        orderBy: { createdAt: 'desc' },
        take: 200,
        select: { productId: true, categoryId: true, createdAt: true, product: { select: { brandId: true } } },
      }),
      this.prisma.orderItem.findMany({ where: purchasedWhere, distinct: ['productId'], select: { productId: true } }),
    ]);

    const signals: AffinitySignal[] = [
      ...views.map((v) => ({ categoryId: v.product.categoryId, brandId: v.product.brandId, weight: viewWeight(v.count, v.viewedAt, now) })),
      ...wishlist.map((w) => ({
        categoryId: w.product.categoryId,
        brandId: w.product.brandId,
        weight: SIGNAL_WEIGHTS.wishlist * recencyWeight(w.createdAt, now, HALF_LIFE_DAYS.wishlist),
      })),
      ...purchases.map((p) => ({
        categoryId: p.categoryId,
        brandId: p.product.brandId,
        weight: SIGNAL_WEIGHTS.purchase * recencyWeight(p.createdAt, now, HALF_LIFE_DAYS.purchase),
      })),
    ];
    const bought = new Set(purchased.map((p) => p.productId));
    if (signals.length === 0) {
      const ids = (await this.popularIds(limit, bought)).map((c) => c.id);
      return { ids, personalized: false, strategy: 'popular', computedAt: Date.now() };
    }

    const affinity = buildAffinity(signals);
    const seeds = [...new Set([...purchases.map((p) => p.productId), ...wishlist.map((w) => w.productId), ...views.slice(0, 20).map((v) => v.productId)])].slice(0, 60);
    const coRows = await this.coPurchaseCounts(seeds, userId, 60);
    const coPurchase = normaliseCounts(coRows);

    const notBought: Prisma.ProductWhereInput = { ...availableWhere, id: { notIn: [...bought] } };
    const topCategories = topKeys(affinity.category, 5);
    const topBrands = topKeys(affinity.brand, 5);
    const [byCategory, byBrand, byCoPurchase] = await Promise.all([
      topCategories.length
        ? this.prisma.product.findMany({ where: { ...notBought, categoryId: { in: topCategories } }, select: rankSelect, orderBy: [{ soldCount: 'desc' }, { ratingAvg: 'desc' }], take: 120 })
        : Promise.resolve([]),
      topBrands.length
        ? this.prisma.product.findMany({ where: { ...notBought, brandId: { in: topBrands } }, select: rankSelect, orderBy: [{ soldCount: 'desc' }, { ratingAvg: 'desc' }], take: 60 })
        : Promise.resolve([]),
      coRows.length
        ? this.prisma.product.findMany({ where: { ...notBought, id: { in: coRows.map((r) => r.id), notIn: [...bought] } }, select: rankSelect })
        : Promise.resolve([]),
    ]);
    const pool = new Map<string, RankCandidate>();
    for (const r of [...byCategory, ...byBrand, ...byCoPurchase]) if (!bought.has(r.id)) pool.set(r.id, toCandidate(r));
    const candidates = [...pool.values()];
    const maxSold = Math.max(0, ...candidates.map((c) => c.soldCount));
    const viewed = new Set(views.map((v) => v.productId));
    const picked = diversifyByBrand(
      rank(candidates, (c) => personalScore(c, { affinity, coPurchase, viewed, maxSold })),
      limit,
      MAX_PER_BRAND,
    );
    if (picked.length < limit) {
      const exclude = new Set([...bought, ...picked.map((p) => p.id)]);
      const brandCounts = new Map<string, number>();
      for (const p of picked) if (p.brandId) brandCounts.set(p.brandId, (brandCounts.get(p.brandId) ?? 0) + 1);
      const fill = await this.popularIds(limit, exclude);
      for (const f of fill) {
        if (picked.length >= limit) break;
        if (f.brandId && (brandCounts.get(f.brandId) ?? 0) >= MAX_PER_BRAND) continue;
        if (f.brandId) brandCounts.set(f.brandId, (brandCounts.get(f.brandId) ?? 0) + 1);
        picked.push(f);
      }
      for (const f of fill) if (picked.length < limit && !picked.some((p) => p.id === f.id)) picked.push(f);
    }
    return { ids: picked.map((p) => p.id), personalized: true, strategy: 'personalized', computedAt: Date.now() };
  }

  /**
   * Products bought in the same (non-cancelled, paid or COD) orders as `seeds`, by other users who
   * have personalisation enabled; counted by distinct orders.
   */
  private async coPurchaseCounts(seeds: string[], excludeUserId: string | null, take: number): Promise<{ id: string; n: number }[]> {
    if (seeds.length === 0) return [];
    const rows = await this.prisma.$queryRaw<{ id: string; n: number }[]>`
      SELECT oi2."productId" AS "id", count(DISTINCT oi2."orderId")::int AS "n"
      FROM "OrderItem" oi1
      JOIN "OrderItem" oi2 ON oi2."orderId" = oi1."orderId" AND oi2."productId" <> oi1."productId"
      JOIN "Order" o ON o."id" = oi1."orderId"
      JOIN "User" u ON u."id" = o."userId"
      WHERE oi1."productId" = ANY(${seeds}::text[])
        AND oi2."productId" <> ALL(${seeds}::text[])
        AND o."status" NOT IN ('CANCELLED', 'PENDING_PAYMENT', 'PAYMENT_FAILED')
        AND oi1."status" <> 'CANCELLED' AND oi2."status" <> 'CANCELLED'
        AND u."personalizationEnabled" = true
        AND (${excludeUserId}::text IS NULL OR o."userId" <> ${excludeUserId}::text)
      GROUP BY oi2."productId"
      ORDER BY "n" DESC, oi2."productId" ASC
      LIMIT ${take}`;
    return rows.map((r) => ({ id: r.id, n: Number(r.n) }));
  }

  // ── similar ───────────────────────────────────────────────────────────────
  async similar(productId: string, limit: number): Promise<RecommendationList> {
    const cached = await this.redis.remember<CachedIds>(`reco:similar:${productId}:${limit}`, CACHE_TTL_SECONDS, () => this.computeSimilar(productId, limit));
    return this.hydrate(cached);
  }

  private async loadBase(productId: string) {
    const base = await this.prisma.product.findFirst({
      where: { ...publicProductWhere, id: productId },
      select: { ...rankSelect, category: { select: { id: true, path: true, parentId: true } } },
    });
    if (!base) throw AppException.notFound('Product');
    return base;
  }

  private async subtreeIds(path: string): Promise<string[]> {
    const rows = await this.prisma.category.findMany({ where: { isActive: true, OR: [{ path }, { path: { startsWith: `${path}/` } }] }, select: { id: true } });
    return rows.map((r) => r.id);
  }

  async computeSimilar(productId: string, limit: number): Promise<CachedIds> {
    const base = await this.loadBase(productId);
    const own = await this.subtreeIds(base.category.path);
    const parent = base.category.parentId ? await this.prisma.category.findUnique({ where: { id: base.category.parentId }, select: { path: true } }) : null;
    const wide = parent ? await this.subtreeIds(parent.path) : own;
    const p = base.minPricePaise;
    const notBase: Prisma.ProductWhereInput = { ...availableWhere, id: { not: base.id } };
    const [inBand, ownAny, wideInBand, coViewRows] = await Promise.all([
      this.prisma.product.findMany({
        where: { ...notBase, categoryId: { in: own }, minPricePaise: { gte: Math.floor(p * 0.6), lte: Math.ceil(p * 1.4) } },
        select: rankSelect, orderBy: [{ soldCount: 'desc' }, { ratingAvg: 'desc' }], take: 100,
      }),
      this.prisma.product.findMany({ where: { ...notBase, categoryId: { in: own } }, select: rankSelect, orderBy: [{ soldCount: 'desc' }, { ratingAvg: 'desc' }], take: 60 }),
      wide !== own
        ? this.prisma.product.findMany({
            where: { ...notBase, categoryId: { in: wide }, minPricePaise: { gte: Math.floor(p * 0.6), lte: Math.ceil(p * 1.4) } },
            select: rankSelect, orderBy: [{ soldCount: 'desc' }, { ratingAvg: 'desc' }], take: 60,
          })
        : Promise.resolve([]),
      this.prisma.$queryRaw<{ id: string; n: number }[]>`
        SELECT pv2."productId" AS "id", count(DISTINCT pv2."userId")::int AS "n"
        FROM "ProductView" pv1
        JOIN "ProductView" pv2 ON pv2."userId" = pv1."userId" AND pv2."productId" <> pv1."productId"
        JOIN "User" u ON u."id" = pv1."userId"
        WHERE pv1."productId" = ${base.id} AND u."personalizationEnabled" = true
        GROUP BY pv2."productId"
        ORDER BY "n" DESC, pv2."productId" ASC
        LIMIT 100`,
    ]);
    const pool = new Map<string, RankCandidate>();
    for (const r of [...inBand, ...ownAny, ...wideInBand]) pool.set(r.id, toCandidate(r));
    const candidates = [...pool.values()];
    const maxSold = Math.max(0, ...candidates.map((c) => c.soldCount));
    const input = {
      base: { id: base.id, categoryId: base.categoryId, brandId: base.brandId, pricePaise: p },
      ownSubtree: new Set(own),
      coView: normaliseCounts(coViewRows.map((r) => ({ id: r.id, n: Number(r.n) }))),
      maxSold,
    };
    const ids = rank(candidates, (c) => similarScore(c, input)).slice(0, limit).map((c) => c.id);
    return { ids, personalized: false, strategy: 'similar', computedAt: Date.now() };
  }

  // ── frequently bought together ──────────────────────────────────────────────
  async boughtTogether(productId: string, limit: number): Promise<RecommendationList> {
    const cached = await this.redis.remember<CachedIds>(`reco:fbt:${productId}:${limit}`, CACHE_TTL_SECONDS, () => this.computeBoughtTogether(productId, limit));
    return this.hydrate(cached);
  }

  async computeBoughtTogether(productId: string, limit: number): Promise<CachedIds> {
    const base = await this.loadBase(productId);
    const coRows = await this.coPurchaseCounts([base.id], null, 100);
    const counts = new Map(coRows.map((r) => [r.id, r.n]));
    const co = coRows.length
      ? await this.prisma.product.findMany({ where: { ...availableWhere, id: { in: coRows.map((r) => r.id) } }, select: rankSelect })
      : [];
    const picked = co
      .sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || b.soldCount - a.soldCount || a.id.localeCompare(b.id))
      .slice(0, limit)
      .map((r) => r.id);
    const fromCoPurchase = picked.length;

    if (picked.length < limit) {
      // fallback: cheaper complementary items ("accessories") from the same top-level category tree
      const rootId = base.category.path.split('/')[0] ?? base.category.id;
      const root = await this.prisma.category.findUnique({ where: { id: rootId }, select: { path: true } });
      const tree = await this.subtreeIds(root?.path ?? base.category.path);
      const others = tree.filter((id) => id !== base.categoryId);
      const exclude = [base.id, ...picked];
      const p = base.minPricePaise;
      const order: Prisma.ProductOrderByWithRelationInput[] = [{ soldCount: 'desc' }, { ratingAvg: 'desc' }, { id: 'asc' }];
      const tiers: Prisma.ProductWhereInput[] = [
        ...(others.length ? [{ categoryId: { in: others }, minPricePaise: { lte: Math.ceil(p * 0.5) } }] : []),
        { categoryId: { in: tree }, minPricePaise: { lte: Math.ceil(p * 0.5) } },
        { categoryId: { in: tree }, minPricePaise: { lte: p } },
        { categoryId: { in: tree } },
      ];
      for (const tier of tiers) {
        if (picked.length >= limit) break;
        const rows = await this.prisma.product.findMany({
          where: { ...availableWhere, ...tier, id: { notIn: exclude } },
          select: { id: true },
          orderBy: order,
          take: limit - picked.length,
        });
        for (const r of rows) {
          picked.push(r.id);
          exclude.push(r.id);
        }
      }
    }
    const strategy: RecommendationStrategy = fromCoPurchase === 0 ? 'category' : fromCoPurchase === picked.length ? 'co-purchase' : 'mixed';
    return { ids: picked, personalized: false, strategy, computedAt: Date.now() };
  }

  // ── rendering ─────────────────────────────────────────────────────────────
  /** Live cards in cached order; products that became unavailable since caching are dropped. */
  private async hydrate(c: CachedIds): Promise<RecommendationList> {
    if (c.ids.length === 0) return { items: [], personalized: c.personalized, strategy: c.strategy };
    const [rows, pricing] = await Promise.all([
      this.prisma.product.findMany({ where: { ...availableWhere, id: { in: c.ids } }, select: productCardSelect }),
      this.settings.pricingSettings(),
    ]);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const now = new Date();
    const items: ProductCard[] = [];
    for (const id of c.ids) {
      const row = byId.get(id);
      if (row) items.push(toProductCard(row, { freeShippingThresholdPaise: pricing.freeShippingThresholdPaise, now }));
    }
    return { items, personalized: c.personalized, strategy: c.strategy };
  }
}

