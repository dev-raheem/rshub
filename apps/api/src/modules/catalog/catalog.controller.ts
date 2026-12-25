import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type {
  BrandSummary,
  CategoryDetail,
  CategoryNode,
  Paginated,
  ProductCard,
  ProductDetail,
  SearchResult,
  SellerPublicProfile,
} from '@rshub/shared';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, OptionalUser, Public } from '../../common/auth/decorators.js';
import { BrandService } from './brand.service.js';
import { CatalogCardsService } from './catalog-cards.service.js';
import type { BrandDetail, SearchSuggestions, SitemapEntry } from './catalog.dto.js';
import {
  brandListQuerySchema,
  byIdsQuerySchema,
  catalogSearchSchema,
  relatedQuerySchema,
  sitemapQuerySchema,
  slugParam,
  suggestQuerySchema,
  type CatalogSearchInput,
} from './catalog.schemas.js';
import { CategoryService } from './category.service.js';
import { ProductPublicService } from './product-public.service.js';
import { SearchService } from './search.service.js';

/** Storefront catalog: categories, brands, search, product pages, stores, sitemap feeds. */
@ApiTags('catalog')
@Controller()
export class CatalogController {
  constructor(
    private readonly categories: CategoryService,
    private readonly brands: BrandService,
    private readonly search: SearchService,
    private readonly cards: CatalogCardsService,
    private readonly products: ProductPublicService,
  ) {}

  // ── categories & brands ───────────────────────────────────────────────────
  @Public()
  @Get('categories')
  categoryTree(): Promise<CategoryNode[]> {
    return this.categories.tree();
  }

  @Public()
  @Get('categories/:slug')
  category(@Param('slug', { schema: slugParam }) slug: string): Promise<CategoryDetail> {
    return this.categories.detail(slug);
  }

  @Public()
  @Get('brands')
  brandList(@Query({ schema: brandListQuerySchema }) q: z.infer<typeof brandListQuerySchema>): Promise<BrandSummary[]> {
    return this.brands.list(q.featured === true);
  }

  @Public()
  @Get('brands/:slug')
  brand(@Param('slug', { schema: slugParam }) slug: string): Promise<BrandDetail> {
    return this.brands.detail(slug);
  }

  // ── products (static routes MUST precede /products/:slug) ─────────────────
  @Public()
  @Get('products')
  searchProducts(@Query({ schema: catalogSearchSchema }) q: CatalogSearchInput): Promise<SearchResult> {
    return this.search.search(q);
  }

  @Public()
  @Get('products/suggest')
  suggest(@Query({ schema: suggestQuerySchema }) q: z.infer<typeof suggestQuerySchema>): Promise<SearchSuggestions> {
    return this.search.suggest(q.q);
  }

  @Public()
  @Get('products/by-ids')
  byIds(@Query({ schema: byIdsQuerySchema }) q: z.infer<typeof byIdsQuerySchema>): Promise<ProductCard[]> {
    return this.cards.byIds(q.ids);
  }

  @Public()
  @Get('products/:slug')
  product(@Param('slug', { schema: slugParam }) slug: string, @OptionalUser() user: AuthUser | null): Promise<ProductDetail> {
    return this.products.detail(slug, user);
  }

  @Public()
  @Get('products/:slug/related')
  related(
    @Param('slug', { schema: slugParam }) slug: string,
    @Query({ schema: relatedQuerySchema }) q: z.infer<typeof relatedQuerySchema>,
  ): Promise<ProductCard[]> {
    return this.products.related(slug, q.limit);
  }

  // ── stores ────────────────────────────────────────────────────────────────
  @Public()
  @Get('stores/:slug')
  store(@Param('slug', { schema: slugParam }) slug: string): Promise<SellerPublicProfile> {
    return this.products.store(slug);
  }

  @Public()
  @Get('stores/:slug/products')
  storeProducts(@Param('slug', { schema: slugParam }) slug: string, @Query({ schema: catalogSearchSchema }) q: CatalogSearchInput): Promise<SearchResult> {
    return this.products.storeProducts(slug, q);
  }

  // ── sitemap feeds ─────────────────────────────────────────────────────────
  @Public()
  @Get('sitemap/products')
  sitemapProducts(@Query({ schema: sitemapQuerySchema }) q: z.infer<typeof sitemapQuerySchema>): Promise<Paginated<SitemapEntry>> {
    return this.products.sitemapProducts(q);
  }

  @Public()
  @Get('sitemap/categories')
  sitemapCategories(): Promise<SitemapEntry[]> {
    return this.categories.sitemap();
  }

  // ── personal ──────────────────────────────────────────────────────────────
  @Get('me/recently-viewed')
  recentlyViewed(@CurrentUser() user: AuthUser): Promise<ProductCard[]> {
    return this.products.recentlyViewed(user);
  }
}
