import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { zId, type Paginated } from '@rshub/shared';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators.js';
import { BrandService } from './brand.service.js';
import { CatalogInventoryService } from './catalog-inventory.service.js';
import type {
  AdminBrandView,
  AdminCategoryView,
  InventoryItemView,
  InventoryLogView,
  ManagedProductDetail,
  ManagedProductListItem,
  StockAdjustResult,
} from './catalog.dto.js';
import {
  adminBrandListSchema,
  adminLowStockSchema,
  adminProductListSchema,
  brandCreateSchema,
  brandPatchSchema,
  categoryCreateSchema,
  categoryPatchSchema,
  featureSchema,
  inventoryLogsSchema,
  productPatchSchema,
  rejectSchema,
  stockAdjustSchema,
  type AdminBrandListQuery,
  type AdminLowStockQuery,
  type AdminProductListQuery,
  type BrandCreateInput,
  type BrandPatchInput,
  type CategoryCreateInput,
  type CategoryPatchInput,
  type InventoryLogsQuery,
  type ProductPatchInput,
  type StockAdjustInput,
} from './catalog.schemas.js';
import { CategoryService } from './category.service.js';
import { ProductManageService } from './product-manage.service.js';

/** Admin panel: all products (moderation), categories, brands, inventory. */
@ApiTags('admin-catalog')
@Controller('admin')
export class AdminCatalogController {
  constructor(
    private readonly products: ProductManageService,
    private readonly categories: CategoryService,
    private readonly brands: BrandService,
    private readonly inventory: CatalogInventoryService,
  ) {}

  // ── products ──────────────────────────────────────────────────────────────
  @Get('products')
  @RequirePermissions('catalog.read')
  listProducts(@Query({ schema: adminProductListSchema }) q: AdminProductListQuery): Promise<Paginated<ManagedProductListItem>> {
    return this.products.list({}, q);
  }

  @Get('products/:id')
  @RequirePermissions('catalog.read')
  getProduct(@Param('id', { schema: zId }) id: string): Promise<ManagedProductDetail> {
    return this.products.get({}, id);
  }

  @Patch('products/:id')
  @RequirePermissions('catalog.manage')
  updateProduct(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: zId }) id: string,
    @Body({ schema: productPatchSchema }) body: ProductPatchInput,
  ): Promise<ManagedProductDetail> {
    return this.products.update({ kind: 'admin', userId: user.id }, id, body);
  }

  @Post('products/:id/approve')
  @HttpCode(200)
  @RequirePermissions('catalog.moderate')
  approve(@Param('id', { schema: zId }) id: string): Promise<ManagedProductDetail> {
    return this.products.approve(id);
  }

  @Post('products/:id/reject')
  @HttpCode(200)
  @RequirePermissions('catalog.moderate')
  reject(@Param('id', { schema: zId }) id: string, @Body({ schema: rejectSchema }) body: z.infer<typeof rejectSchema>): Promise<ManagedProductDetail> {
    return this.products.reject(id, body.reason);
  }

  @Post('products/:id/feature')
  @HttpCode(200)
  @RequirePermissions('catalog.manage')
  feature(@Param('id', { schema: zId }) id: string, @Body({ schema: featureSchema }) body: z.infer<typeof featureSchema>): Promise<ManagedProductDetail> {
    return this.products.feature(id, body.isFeatured);
  }

  @Post('products/:id/archive')
  @HttpCode(200)
  @RequirePermissions('catalog.manage')
  async archive(@Param('id', { schema: zId }) id: string): Promise<ManagedProductDetail> {
    await this.products.archive({}, id);
    return this.products.get({}, id);
  }

  // ── categories ────────────────────────────────────────────────────────────
  @Get('categories')
  @RequirePermissions('catalog.manage')
  listCategories(): Promise<AdminCategoryView[]> {
    return this.categories.adminList();
  }

  @Get('categories/:id')
  @RequirePermissions('catalog.manage')
  getCategory(@Param('id', { schema: zId }) id: string): Promise<AdminCategoryView> {
    return this.categories.adminGet(id);
  }

  @Post('categories')
  @RequirePermissions('catalog.manage')
  createCategory(@Body({ schema: categoryCreateSchema }) body: CategoryCreateInput): Promise<AdminCategoryView> {
    return this.categories.create(body);
  }

  @Patch('categories/:id')
  @RequirePermissions('catalog.manage')
  updateCategory(@Param('id', { schema: zId }) id: string, @Body({ schema: categoryPatchSchema }) body: CategoryPatchInput): Promise<AdminCategoryView> {
    return this.categories.update(id, body);
  }

  @Delete('categories/:id')
  @HttpCode(204)
  @RequirePermissions('catalog.manage')
  async deleteCategory(@Param('id', { schema: zId }) id: string): Promise<void> {
    await this.categories.remove(id);
  }

  // ── brands ────────────────────────────────────────────────────────────────
  @Get('brands')
  @RequirePermissions('catalog.manage')
  listBrands(@Query({ schema: adminBrandListSchema }) q: AdminBrandListQuery): Promise<Paginated<AdminBrandView>> {
    return this.brands.adminList(q);
  }

  @Get('brands/:id')
  @RequirePermissions('catalog.manage')
  getBrand(@Param('id', { schema: zId }) id: string): Promise<AdminBrandView> {
    return this.brands.adminGet(id);
  }

  @Post('brands')
  @RequirePermissions('catalog.manage')
  createBrand(@Body({ schema: brandCreateSchema }) body: BrandCreateInput): Promise<AdminBrandView> {
    return this.brands.create(body);
  }

  @Patch('brands/:id')
  @RequirePermissions('catalog.manage')
  updateBrand(@Param('id', { schema: zId }) id: string, @Body({ schema: brandPatchSchema }) body: BrandPatchInput): Promise<AdminBrandView> {
    return this.brands.update(id, body);
  }

  @Delete('brands/:id')
  @HttpCode(204)
  @RequirePermissions('catalog.manage')
  async deleteBrand(@Param('id', { schema: zId }) id: string): Promise<void> {
    await this.brands.remove(id);
  }

  // ── inventory ─────────────────────────────────────────────────────────────
  @Get('inventory/low-stock')
  @RequirePermissions('inventory.manage')
  lowStock(@Query({ schema: adminLowStockSchema }) q: AdminLowStockQuery): Promise<Paginated<InventoryItemView>> {
    return this.inventory.list({ sellerId: q.sellerId, q: q.q, lowStockOnly: true }, q);
  }

  @Get('inventory/logs')
  @RequirePermissions('inventory.manage')
  inventoryLogs(@Query({ schema: inventoryLogsSchema }) q: InventoryLogsQuery): Promise<Paginated<InventoryLogView>> {
    return this.inventory.logs({}, q);
  }

  @Patch('variants/:variantId/stock')
  @RequirePermissions('inventory.manage')
  adjustStock(
    @CurrentUser() user: AuthUser,
    @Param('variantId', { schema: zId }) variantId: string,
    @Body({ schema: stockAdjustSchema }) body: StockAdjustInput,
  ): Promise<StockAdjustResult> {
    return this.inventory.adjustStock({}, variantId, body, user.id);
  }
}
