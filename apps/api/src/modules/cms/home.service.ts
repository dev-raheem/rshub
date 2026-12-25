import { Injectable } from '@nestjs/common';
import type { Banner, BrandSummary, HomePage, HomeSection, HomeSectionType, ProductCard } from '@rshub/shared';
import { Prisma, PrismaService } from '../../common/prisma/prisma.service.js';
import { RedisService } from '../../common/redis/redis.service.js';
import { SettingsService } from '../../common/settings/settings.service.js';
import type { HomepageSection } from '../../generated/prisma/client.js';
import { productCardSelect, publicProductWhere, toProductCard, type CardContext } from '../catalog/product-card.js';
import { bannersCacheKey, HOME_CACHE_KEY, HOME_CACHE_TTL } from './cms-cache.service.js';
import type { BannerPlacement, SectionConfig } from './cms-schemas.js';

const DEFAULT_LIMIT = 12;
const MAX_BANNERS = 10;
const DEALS_MIN_DISCOUNT = 30;
const TRENDING_WINDOW_DAYS = 60;

type CategoryCard = NonNullable<HomeSection['categories']>[number];

/**
 * Public homepage composition (GET /home) and banner feeds (GET /banners). Products are rendered
 * with the shared catalog contract (publicProductWhere + productCardSelect + toProductCard).
 * Sections that resolve to no content are omitted, except RECOMMENDED and RECENTLY_VIEWED, which are
 * personalised and returned WITHOUT products (clients fill them from /recommendations/for-you and
 * /me/recently-viewed).
 */
@Injectable()
export class HomeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly settings: SettingsService,
  ) {}

  home(): Promise<HomePage> {
    return this.redis.remember(HOME_CACHE_KEY, HOME_CACHE_TTL, () => this.compose(new Date()));
  }

  banners(placement: BannerPlacement): Promise<Banner[]> {
    return this.redis.remember(bannersCacheKey(placement), HOME_CACHE_TTL, () => this.liveBanners(placement, new Date(), MAX_BANNERS));
  }

  async compose(now: Date): Promise<HomePage> {
    const rows = await this.prisma.homepageSection.findMany({
      where: {
        isActive: true,
        AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
      },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
    const ctx: CardContext = { freeShippingThresholdPaise: Number(await this.settings.get('shipping.freeThresholdPaise')), now };
    const sections: HomeSection[] = [];
    for (const row of rows) {
      const section = await this.resolve(row, ctx, now);
      if (section) sections.push(section);
    }
    return { sections };
  }

  private async resolve(row: HomepageSection, ctx: CardContext, now: Date): Promise<HomeSection | null> {
    const config = (row.config ?? {}) as SectionConfig;
    const limit = config.limit ?? DEFAULT_LIMIT;
    const base: HomeSection = {
      id: row.id,
      type: row.type as HomeSectionType,
      title: row.title,
      subtitle: row.subtitle,
      endsAt: null,
      viewAllUrl: config.viewAllUrl ?? null,
    };
    const withProducts = (products: ProductCard[]) => (products.length ? { ...base, products } : null);

    switch (row.type) {
      case 'HERO_BANNERS':
      case 'PROMO_STRIP': {
        const banners = await this.liveBanners(row.type === 'HERO_BANNERS' ? 'HOME_HERO' : 'HOME_STRIP', now, config.limit ?? MAX_BANNERS);
        return banners.length ? { ...base, banners } : null;
      }
      case 'DEALS': {
        if (config.productIds) return withProducts(await this.cardsByIds(config.productIds, ctx));
        const scope = await this.categoryScope(config.categorySlug);
        if (scope === false) return null;
        return withProducts(
          await this.cards({ discountPercent: { gte: DEALS_MIN_DISCOUNT }, totalStock: { gt: 0 }, ...scope }, [{ discountPercent: 'desc' }, { soldCount: 'desc' }, { id: 'asc' }], limit, ctx),
        );
      }
      case 'FLASH_SALE': {
        if (!config.endsAt || new Date(config.endsAt) <= now || !config.productIds) return null;
        const products = await this.cardsByIds(config.productIds, ctx);
        return products.length ? { ...base, endsAt: new Date(config.endsAt).toISOString(), products } : null;
      }
      case 'BEST_SELLERS': {
        const scope = await this.categoryScope(config.categorySlug);
        if (scope === false) return null;
        return withProducts(await this.cards({ totalStock: { gt: 0 }, ...scope }, [{ soldCount: 'desc' }, { ratingCount: 'desc' }, { id: 'asc' }], limit, ctx));
      }
      case 'TRENDING': {
        const scope = await this.categoryScope(config.categorySlug);
        if (scope === false) return null;
        const since = new Date(now.getTime() - TRENDING_WINDOW_DAYS * 86_400_000);
        const trending = await this.cards(
          { totalStock: { gt: 0 }, publishedAt: { gte: since }, viewCount: { gt: 0 }, ...scope },
          [{ viewCount: 'desc' }, { soldCount: 'desc' }, { id: 'asc' }],
          limit,
          ctx,
        );
        if (trending.length < limit) {
          // fallback: fill with all-time best sellers not already shown
          const filler = await this.cards(
            { totalStock: { gt: 0 }, id: { notIn: trending.map((p) => p.id) }, ...scope },
            [{ soldCount: 'desc' }, { viewCount: 'desc' }, { id: 'asc' }],
            limit - trending.length,
            ctx,
          );
          trending.push(...filler);
        }
        return withProducts(trending);
      }
      case 'NEW_ARRIVALS': {
        const scope = await this.categoryScope(config.categorySlug);
        if (scope === false) return null;
        return withProducts(
          await this.cards({ totalStock: { gt: 0 }, ...scope }, [{ publishedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }, { id: 'asc' }], limit, ctx),
        );
      }
      case 'PRODUCT_LIST': {
        if (config.productIds) return withProducts(await this.cardsByIds(config.productIds, ctx));
        if (!config.categorySlug) return null;
        const scope = await this.categoryScope(config.categorySlug);
        if (scope === false) return null;
        return withProducts(await this.cards(scope, [{ soldCount: 'desc' }, { ratingAvg: 'desc' }, { id: 'asc' }], limit, ctx));
      }
      case 'TOP_BRANDS': {
        const brands = config.brandIds ? await this.brandsByIds(config.brandIds) : await this.featuredBrands(limit);
        return brands.length ? { ...base, brands } : null;
      }
      case 'FEATURED_CATEGORIES': {
        const categories = config.categoryIds ? await this.categoriesByIds(config.categoryIds) : await this.topCategories(limit);
        return categories.length ? { ...base, categories } : null;
      }
      case 'RECOMMENDED':
      case 'RECENTLY_VIEWED':
        return base;
      default:
        return null;
    }
  }

  async liveBanners(placement: BannerPlacement, now: Date, take: number): Promise<Banner[]> {
    const rows = await this.prisma.banner.findMany({
      where: {
        placement,
        isActive: true,
        AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
      },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      take,
    });
    return rows.map((b) => ({
      id: b.id,
      title: b.title,
      subtitle: b.subtitle,
      imageUrl: b.imageUrl,
      mobileImageUrl: b.mobileImageUrl,
      linkUrl: b.linkUrl,
      ctaLabel: b.ctaLabel,
      bgColor: b.bgColor,
    }));
  }

  private async cards(
    where: Prisma.ProductWhereInput,
    orderBy: Prisma.ProductOrderByWithRelationInput[],
    take: number,
    ctx: CardContext,
  ): Promise<ProductCard[]> {
    if (take <= 0) return [];
    const rows = await this.prisma.product.findMany({ where: { AND: [publicProductWhere, where] }, orderBy, take, select: productCardSelect });
    return rows.map((r) => toProductCard(r, ctx));
  }

  /** Curated list: only publicly visible products, in the configured order. */
  private async cardsByIds(ids: string[], ctx: CardContext): Promise<ProductCard[]> {
    const rows = await this.prisma.product.findMany({ where: { AND: [publicProductWhere, { id: { in: ids } }] }, select: productCardSelect });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids.flatMap((id) => {
      const r = byId.get(id);
      return r ? [toProductCard(r, ctx)] : [];
    });
  }

  /**
   * Product filter for a category subtree. `{}` when no slug is configured; `false` when the
   * configured category no longer exists or is inactive (the section is then hidden).
   */
  private async categoryScope(slug?: string): Promise<Prisma.ProductWhereInput | false> {
    if (!slug) return {};
    const cat = await this.prisma.category.findUnique({ where: { slug }, select: { id: true, path: true, isActive: true } });
    if (!cat || !cat.isActive) return false;
    const path = cat.path || cat.id;
    return { category: { OR: [{ id: cat.id }, { path: { startsWith: `${path}/` } }] } };
  }

  private async brandsByIds(ids: string[]): Promise<BrandSummary[]> {
    const rows = await this.prisma.brand.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true, name: true, slug: true, logoUrl: true } });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  }

  private featuredBrands(take: number): Promise<BrandSummary[]> {
    return this.prisma.brand.findMany({
      where: { isActive: true, isFeatured: true },
      orderBy: [{ name: 'asc' }],
      take,
      select: { id: true, name: true, slug: true, logoUrl: true },
    });
  }

  private async categoriesByIds(ids: string[]): Promise<CategoryCard[]> {
    const rows = await this.prisma.category.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true, name: true, slug: true, imageUrl: true } });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  }

  private topCategories(take: number): Promise<CategoryCard[]> {
    return this.prisma.category.findMany({
      where: { parentId: null, isActive: true, imageUrl: { not: null } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      take,
      select: { id: true, name: true, slug: true, imageUrl: true },
    });
  }
}
