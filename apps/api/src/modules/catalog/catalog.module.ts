import { Module } from '@nestjs/common';
import { AdminCatalogController } from './admin-catalog.controller.js';
import { BrandService } from './brand.service.js';
import { CatalogCacheService } from './catalog-cache.service.js';
import { CatalogCardsService } from './catalog-cards.service.js';
import { CatalogInventoryService } from './catalog-inventory.service.js';
import { CatalogController } from './catalog.controller.js';
import { CategoryService } from './category.service.js';
import { ProductManageService } from './product-manage.service.js';
import { ProductPublicService } from './product-public.service.js';
import { SearchService } from './search.service.js';
import { SellerCatalogController } from './seller-catalog.controller.js';

/**
 * Catalog, search & inventory management: storefront catalog (categories, brands, full-text search,
 * product pages, stores, sitemap), seller product/stock management and admin moderation.
 * Depends on the global core modules (InventoryModule, NotificationsModule, CommonModule).
 */
@Module({
  controllers: [CatalogController, SellerCatalogController, AdminCatalogController],
  providers: [
    CatalogCacheService,
    CatalogCardsService,
    SearchService,
    CategoryService,
    BrandService,
    ProductPublicService,
    ProductManageService,
    CatalogInventoryService,
  ],
  exports: [CatalogCardsService, SearchService, CatalogCacheService],
})
export class CatalogModule {}
