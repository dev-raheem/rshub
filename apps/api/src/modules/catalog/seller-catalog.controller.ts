import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { zId, type Paginated } from '@rshub/shared';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentSellerId, CurrentUser, RequireSeller } from '../../common/auth/decorators.js';
import { CatalogInventoryService } from './catalog-inventory.service.js';
import type {
  InventoryItemView,
  InventoryLogView,
  ManagedProductDetail,
  ManagedProductListItem,
  ManagedVariantView,
  StockAdjustResult,
} from './catalog.dto.js';
import {
  inventoryListSchema,
  inventoryLogsSchema,
  productCreateSchema,
  productPatchSchema,
  sellerProductListSchema,
  stockAdjustSchema,
  variantPriceSchema,
  type InventoryListQuery,
  type InventoryLogsQuery,
  type ProductCreateInput,
  type ProductPatchInput,
  type SellerProductListQuery,
  type StockAdjustInput,
  type VariantPriceInput,
} from './catalog.schemas.js';
import { ProductManageService } from './product-manage.service.js';

/** Seller panel: own products, variants, stock and price. Everything is scoped by the caller's seller id. */
@ApiTags('seller-catalog')
@RequireSeller()
@Controller('seller')
export class SellerCatalogController {
  constructor(
    private readonly products: ProductManageService,
    private readonly inventory: CatalogInventoryService,
  ) {}

  @Get('products')
  list(@CurrentSellerId() sellerId: string, @Query({ schema: sellerProductListSchema }) q: SellerProductListQuery): Promise<Paginated<ManagedProductListItem>> {
    return this.products.list({ sellerId }, q);
  }

  @Get('products/:id')
  get(@CurrentSellerId() sellerId: string, @Param('id', { schema: zId }) id: string): Promise<ManagedProductDetail> {
    return this.products.get({ sellerId }, id);
  }

  @Post('products')
  create(
    @CurrentSellerId() sellerId: string,
    @CurrentUser() user: AuthUser,
    @Body({ schema: productCreateSchema }) body: ProductCreateInput,
  ): Promise<ManagedProductDetail> {
    return this.products.create(sellerId, user.id, body);
  }

  @Patch('products/:id')
  update(
    @CurrentSellerId() sellerId: string,
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: zId }) id: string,
    @Body({ schema: productPatchSchema }) body: ProductPatchInput,
  ): Promise<ManagedProductDetail> {
    return this.products.update({ kind: 'seller', sellerId, userId: user.id }, id, body);
  }

  @Post('products/:id/submit')
  @HttpCode(200)
  submit(@CurrentSellerId() sellerId: string, @Param('id', { schema: zId }) id: string): Promise<ManagedProductDetail> {
    return this.products.submit(sellerId, id);
  }

  /** Soft delete: the product is ARCHIVED (orders keep referencing it). */
  @Delete('products/:id')
  @HttpCode(204)
  async archive(@CurrentSellerId() sellerId: string, @Param('id', { schema: zId }) id: string): Promise<void> {
    await this.products.archive({ sellerId }, id);
  }

  @Patch('variants/:variantId/stock')
  stock(
    @CurrentSellerId() sellerId: string,
    @CurrentUser() user: AuthUser,
    @Param('variantId', { schema: zId }) variantId: string,
    @Body({ schema: stockAdjustSchema }) body: StockAdjustInput,
  ): Promise<StockAdjustResult> {
    return this.inventory.adjustStock({ sellerId }, variantId, body, user.id);
  }

  @Patch('variants/:variantId/price')
  price(
    @CurrentSellerId() sellerId: string,
    @Param('variantId', { schema: zId }) variantId: string,
    @Body({ schema: variantPriceSchema }) body: VariantPriceInput,
  ): Promise<ManagedVariantView> {
    return this.inventory.updatePrice({ sellerId }, variantId, body);
  }

  @Get('inventory')
  inventoryList(@CurrentSellerId() sellerId: string, @Query({ schema: inventoryListSchema }) q: InventoryListQuery): Promise<Paginated<InventoryItemView>> {
    return this.inventory.list({ sellerId, q: q.q, lowStockOnly: q.lowStockOnly }, q);
  }

  @Get('inventory/logs')
  inventoryLogs(@CurrentSellerId() sellerId: string, @Query({ schema: inventoryLogsSchema }) q: InventoryLogsQuery): Promise<Paginated<InventoryLogView>> {
    return this.inventory.logs({ sellerId }, q);
  }
}
