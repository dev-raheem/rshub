import { Body, Controller, Headers, HttpCode, Post, Res } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { checkoutQuoteSchema, placeOrderSchema, type CheckoutQuote, type PlaceOrderInput, type PlaceOrderResponse } from '@rshub/shared';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser } from '../../common/auth/decorators.js';
import { CheckoutService, type CheckoutQuoteInput } from './checkout.service.js';

@ApiTags('checkout')
@Controller()
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  /** Live price breakdown of the caller's cart for the checkout page. */
  @Post('checkout/quote')
  @HttpCode(200)
  quote(@CurrentUser() user: AuthUser, @Body({ schema: checkoutQuoteSchema }) body: CheckoutQuoteInput): Promise<CheckoutQuote> {
    return this.checkout.quote(user, body);
  }

  /**
   * Place an order from the caller's cart. Requires an Idempotency-Key header; a retry with the same
   * key returns the original order (200 + `Idempotent-Replayed: true`) instead of creating another.
   */
  @Post('orders')
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: '8–100 visible ASCII characters, unique per checkout attempt' })
  async placeOrder(
    @CurrentUser() user: AuthUser,
    @Body({ schema: placeOrderSchema }) body: PlaceOrderInput,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PlaceOrderResponse> {
    const { response, replayed } = await this.checkout.placeOrder(user, body, idempotencyKey);
    res.status(replayed ? 200 : 201);
    if (replayed) res.setHeader('Idempotent-Replayed', 'true');
    return response;
  }
}
