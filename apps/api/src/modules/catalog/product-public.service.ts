import { Injectable, Logger } from '@nestjs/common';
import { stateName, type Paginated, type ProductCard, type ProductDetail, type SearchResult, type SellerPublicProfile } from '@rshub/shared';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { AppException } from '../../common/errors/app-exception.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { CatalogCacheService } from './catalog-cache.service.js';
import { CatalogCardsService } from './catalog-cards.service.js';
import type { SitemapEntry } from './catalog.dto.js';
import { isUniqueViolation } from './catalog.errors.js';
import type { CatalogSearchInput } from './catalog.schemas.js';
import { breadcrumbsFromPath, pathIds } from './category-tree.js';
import { productCardSelect, publicProductWhere, toProductCard } from './product-card.js';
import { productDetailSelect, ratingBreakdown, toProductDetail } from './product-mappers.js';
import { SearchService } from './search.service.js';

export const RECENTLY_VIEWED_LIMIT = 20;
const STORE_TTL_SECONDS = 300;

/** Public product pages, related products, store fronts, sitemap feeds and the "recently viewed" shelf. */
@Injectable()
export class ProductPublicService {
  private readonly logger = new Logger(ProductPublicService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cards: CatalogCardsService,
    private readonly search: SearchService,
    private readonly cache: CatalogCacheService,
  ) {}

  /** ProductDetail for a publicly visible product; records the view (counter + personal history). */
  async detail(slug: string, viewer: AuthUser | null): Promise<ProductDetail> {
    const row = await this.prisma.product.findFirst({ where: { slug, ...publicProductWhere }, select: productDetailSelect });
    if (!row) throw AppException.notFound('Product');
    const [ancestors, ratings, ctx] = await Promise.all([
      this.prisma.category.findMany({ where: { id: { in: pathIds(row.category.path) } }, select: { id: true, name: true, slug: true } }),
      this.prisma.review.groupBy({ by: ['rating'], where: { productId: row.id, status: 'APPROVED' }, _count: { _all: true } }),
      this.cards.context(),
      this.recordView(row.id, viewer),
    ]);
    return toProductDetail(row, ctx, {
      breadcrumbs: breadcrumbsFromPath(row.category.path, new Map(ancestors.map((a) => [a.id, a]))),
      ratingBreakdown: ratingBreakdown(ratings.map((r) => ({ rating: r.rating, count: r._count._all }))),
    });
  }

  /**
   * viewCount += 1 (raw UPDATE: no updatedAt bump, does not fire the search-vector trigger) and, for
   * signed-in users with personalisation enabled, upsert their ProductView. Never fails the page.
   */
  private async recordView(productId: string, viewer: AuthUser | null): Promise<void> {
    try {
      await this.prisma.$executeRaw`UPDATE "Product" SET "viewCount" = "viewCount" + 1 WHERE "id" = ${productId}`;
      if (viewer?.personalizationEnabled) {
        const where = { userId_productId: { userId: viewer.id, productId } };
        try {
          await this.prisma.productView.upsert({
            where,
            create: { userId: viewer.id, productId },
            update: { count: { increment: 1 }, viewedAt: new Date() },
          });
        } catch (err) {
          // concurrent first views of the same product: the other request created the row
          if (!isUniqueViolation(err)) throw err;
          await this.prisma.productView.update({ where, data: { count: { increment: 1 }, viewedAt: new Date() } });
        }
      }
    } catch (err) {
      this.logger.warn(`recording view of ${productId} failed: ${(err as Error).message}`);
    }
  }

  /** Same category first (best sellers), then same brand; never the product itself. */
  async related(slug: string, limit: number): Promise<ProductCard[]> {
    const p = await this.prisma.product.findFirst({ where: { slug, ...publicProductWhere }, select: { id: true, categoryId: true, brandId: true } });
    if (!p) throw AppException.notFound('Product');
    const orderBy = [{ soldCount: 'desc' as const }, { ratingAvg: 'desc' as const }, { id: 'asc' as const }];
    const sameCategory = await this.prisma.product.findMany({
      where: { ...publicProductWhere, categoryId: p.categoryId, id: { not: p.id } },
      orderBy,
      take: limit,
      select: productCardSelect,
    });
    let rows = sameCategory;
    if (rows.length < limit && p.brandId) {
      const sameBrand = await this.prisma.product.findMany({
        where: { ...publicProductWhere, brandId: p.brandId, id: { notIn: [p.id, ...rows.map((r) => r.id)] } },
        orderBy,
        take: limit - rows.length,
        select: productCardSelect,
      });
      rows = [...rows, ...sameBrand];
    }
    const ctx = await this.cards.context();
    return rows.map((r) => toProductCard(r, ctx));
  }

  /** Newest first, max 20, public products only; empty when personalisation is disabled. */
  async recentlyViewed(user: AuthUser): Promise<ProductCard[]> {
    if (!user.personalizationEnabled) return [];
    const views = await this.prisma.productView.findMany({
      where: { userId: user.id, product: publicProductWhere },
      orderBy: [{ viewedAt: 'desc' }, { id: 'asc' }],
      take: RECENTLY_VIEWED_LIMIT,
      select: { productId: true },
    });
    return this.cards.byIds(views.map((v) => v.productId));
  }

  // ── stores ────────────────────────────────────────────────────────────────
  store(slug: string): Promise<SellerPublicProfile> {
    return this.cache.remember(`store:${slug}`, STORE_TTL_SECONDS, async () => {
      const s = await this.prisma.seller.findUnique({
        where: { slug },
        select: {
          id: true,
          storeName: true,
          slug: true,
          status: true,
          description: true,
          logoUrl: true,
          bannerUrl: true,
          ratingAvg: true,
          createdAt: true,
          pickupCity: true,
          pickupState: true,
        },
      });
      if (!s || s.status !== 'APPROVED') throw AppException.notFound('Store');
      const productCount = await this.prisma.product.count({ where: { sellerId: s.id, ...publicProductWhere } });
      return {
        id: s.id,
        storeName: s.storeName,
        slug: s.slug,
        description: s.description,
        logoUrl: s.logoUrl,
        bannerUrl: s.bannerUrl,
        ratingAvg: s.ratingAvg === null ? null : Math.round(s.ratingAvg * 10) / 10,
        productCount,
        joinedAt: s.createdAt.toISOString(),
        location: [s.pickupCity, stateName(s.pickupState)].filter(Boolean).join(', ') || null,
      };
    });
  }

  async storeProducts(slug: string, input: CatalogSearchInput): Promise<SearchResult> {
    const s = await this.prisma.seller.findUnique({ where: { slug }, select: { id: true, status: true } });
    if (!s || s.status !== 'APPROVED') throw AppException.notFound('Store');
    return this.search.search(input, { sellerId: s.id });
  }

  // ── sitemap ───────────────────────────────────────────────────────────────
  async sitemapProducts(q: { page: number; pageSize: number }): Promise<Paginated<SitemapEntry>> {
    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({
        where: publicProductWhere,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { slug: true, updatedAt: true },
        ...skipTake(q),
      }),
      this.prisma.product.count({ where: publicProductWhere }),
    ]);
    return paginated(
      rows.map((r) => ({ slug: r.slug, updatedAt: r.updatedAt.toISOString() })),
      total,
      q,
    );
  }
}
