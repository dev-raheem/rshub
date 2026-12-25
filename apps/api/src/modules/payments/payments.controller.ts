import { Body, Controller, Headers, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { razorpayVerifySchema, zId, type PlaceOrderResponse } from '@rshub/shared';
import type { z } from 'zod';
import type { AuthedRequest, AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, Public, SkipCsrf } from '../../common/auth/decorators.js';
import { PaymentsService, type PaymentVerifyResponse } from './payments.service.js';
import { RazorpayWebhookService, type WebhookResult } from './razorpay-webhook.service.js';

@ApiTags('payments')
@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  /** Razorpay Checkout success handler: verify the signature, re-check with Razorpay, confirm the order. */
  @Post('payments/razorpay/verify')
  @HttpCode(200)
  verify(@CurrentUser() user: AuthUser, @Body({ schema: razorpayVerifySchema }) body: z.infer<typeof razorpayVerifySchema>): Promise<PaymentVerifyResponse> {
    return this.payments.verify(user, body);
  }

  /** (Re)open Razorpay Checkout for the caller's unpaid, unexpired online order. */
  @Post('orders/:id/pay')
  @HttpCode(200)
  pay(@CurrentUser() user: AuthUser, @Param('id', { schema: zId }) id: string): Promise<PlaceOrderResponse> {
    return this.payments.payOrder(user, id);
  }
}

/** Server-to-server Razorpay webhooks (no session, no CSRF; authenticated by HMAC signature). */
@ApiTags('webhooks')
@Controller('webhooks')
export class RazorpayWebhookController {
  constructor(private readonly webhooks: RazorpayWebhookService) {}

  @Post('razorpay')
  @Public()
  @SkipCsrf()
  @SkipThrottle()
  @HttpCode(200)
  @ApiExcludeEndpoint()
  razorpay(
    @Req() req: AuthedRequest,
    @Headers('x-razorpay-signature') signature: string | undefined,
    @Headers('x-razorpay-event-id') eventId: string | undefined,
  ): Promise<{ status: WebhookResult }> {
    return this.webhooks.handle(req.rawBody, signature, eventId);
  }
}
