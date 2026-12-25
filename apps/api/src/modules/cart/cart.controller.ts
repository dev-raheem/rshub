import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  applyCouponSchema,
  cartAddSchema,
  cartMergeSchema,
  cartUpdateSchema,
  zId,
  type CartView,
} from '@rshub/shared';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, Public } from '../../common/auth/decorators.js';
import { cartPreviewSchema, type CartPreviewInput } from './cart.schemas.js';
import { CartService } from './cart.service.js';

/** Coupon codes are guessable secrets: limit how fast one client can probe them (per IP/user). */
const COUPON_APPLY_THROTTLE = { default: { limit: 20, ttl: 60_000 } };
/** Guest previews re-run on every cart edit; generous, but bounded since they can also probe codes. */
const PREVIEW_THROTTLE = { default: { limit: 60, ttl: 60_000 } };

@ApiTags('cart')
@Controller('cart')
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  view(@CurrentUser() user: AuthUser): Promise<CartView> {
    return this.cart.view(user.id);
  }

  @Get('count')
  async count(@CurrentUser() user: AuthUser): Promise<{ count: number }> {
    return { count: await this.cart.count(user.id) };
  }

  @Post('items')
  @HttpCode(200)
  add(
    @CurrentUser() user: AuthUser,
    @Body({ schema: cartAddSchema }) body: z.infer<typeof cartAddSchema>,
  ): Promise<CartView> {
    return this.cart.addItem(user.id, body.variantId, body.quantity);
  }

  @Patch('items/:id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: zId }) id: string,
    @Body({ schema: cartUpdateSchema }) body: z.infer<typeof cartUpdateSchema>,
  ): Promise<CartView> {
    return this.cart.updateItem(user.id, id, body.quantity);
  }

  @Delete('items/:id')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: zId }) id: string,
  ): Promise<CartView> {
    return this.cart.removeItem(user.id, id);
  }

  @Delete()
  clear(@CurrentUser() user: AuthUser): Promise<CartView> {
    return this.cart.clear(user.id);
  }

  /** Merge the guest (localStorage) cart into the account cart right after sign-in. */
  @Post('merge')
  @HttpCode(200)
  merge(
    @CurrentUser() user: AuthUser,
    @Body({ schema: cartMergeSchema }) body: z.infer<typeof cartMergeSchema>,
  ): Promise<CartView> {
    return this.cart.merge(user.id, body.items);
  }

  @Post('coupon')
  @HttpCode(200)
  @Throttle(COUPON_APPLY_THROTTLE)
  applyCoupon(
    @CurrentUser() user: AuthUser,
    @Body({ schema: applyCouponSchema }) body: z.infer<typeof applyCouponSchema>,
  ): Promise<CartView> {
    return this.cart.applyCoupon(user.id, body.code);
  }

  @Delete('coupon')
  removeCoupon(@CurrentUser() user: AuthUser): Promise<CartView> {
    return this.cart.removeCoupon(user.id);
  }

  /** Live prices/stock for a guest cart. Nothing is persisted; per-user coupon limits are not applied. */
  @Public()
  @Post('preview')
  @HttpCode(200)
  @Throttle(PREVIEW_THROTTLE)
  preview(@Body({ schema: cartPreviewSchema }) body: CartPreviewInput): Promise<CartView> {
    return this.cart.preview(body.items, body.couponCode);
  }
}
