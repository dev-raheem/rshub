import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { zId, type CartView, type Paginated, type ProductCard } from '@rshub/shared';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser } from '../../common/auth/decorators.js';
import { pageQuerySchema, type PageQuery } from '../../common/http/pagination.js';
import { WishlistService, type WishlistMutationResult } from './wishlist.service.js';

const wishlistAddSchema = z.object({ productId: zId });

@ApiTags('wishlist')
@Controller('wishlist')
export class WishlistController {
  constructor(private readonly wishlist: WishlistService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query({ schema: pageQuerySchema }) q: PageQuery,
  ): Promise<Paginated<ProductCard>> {
    return this.wishlist.list(user.id, q);
  }

  @Get('ids')
  async ids(@CurrentUser() user: AuthUser): Promise<{ productIds: string[] }> {
    return { productIds: await this.wishlist.ids(user.id) };
  }

  @Post()
  @HttpCode(200)
  add(
    @CurrentUser() user: AuthUser,
    @Body({ schema: wishlistAddSchema }) body: z.infer<typeof wishlistAddSchema>,
  ): Promise<WishlistMutationResult> {
    return this.wishlist.add(user.id, body.productId);
  }

  @Delete(':productId')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('productId', { schema: zId }) productId: string,
  ): Promise<void> {
    await this.wishlist.remove(user.id, productId);
  }

  @Post(':productId/move-to-cart')
  @HttpCode(200)
  moveToCart(
    @CurrentUser() user: AuthUser,
    @Param('productId', { schema: zId }) productId: string,
  ): Promise<CartView> {
    return this.wishlist.moveToCart(user.id, productId);
  }
}
