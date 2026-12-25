import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Public, SkipCsrf } from '../../common/auth/decorators.js';
import type { ServiceabilityResponse } from './fulfilment.dto.js';
import { serviceabilityQuerySchema, shiprocketWebhookSchema, type ShiprocketWebhookPayload } from './fulfilment.schemas.js';
import { CourierTrackingService } from './shipping/courier-tracking.service.js';
import { ShippingService } from './shipping/shipping.service.js';
import { ShiprocketWebhookGuard } from './shipping/shiprocket-webhook.guard.js';
import { courierUpdateFromWebhook } from './shipping/shiprocket-webhook.js';

@ApiTags('shipping')
@Controller()
export class ShippingController {
  constructor(
    private readonly shipping: ShippingService,
    private readonly tracking: CourierTrackingService,
  ) {}

  /** PIN-code delivery check for the storefront (optionally for a product, from its seller's pickup PIN). */
  @Public()
  @Get('shipping/serviceability')
  serviceability(@Query({ schema: serviceabilityQuerySchema }) q: z.infer<typeof serviceabilityQuerySchema>): Promise<ServiceabilityResponse> {
    return this.shipping.serviceability(q.pincode, q.productId);
  }

  /**
   * Shiprocket tracking webhook (authenticated by the x-api-key token). Always 200 for accepted
   * payloads, including duplicates and unknown AWBs, so Shiprocket does not retry them.
   * `/webhooks/courier-tracking` is an alias for panels that reject URLs containing the provider name.
   */
  @Public()
  @SkipCsrf()
  @UseGuards(ShiprocketWebhookGuard)
  @Post(['webhooks/shiprocket', 'webhooks/courier-tracking'])
  @HttpCode(200)
  async shiprocketWebhook(@Body({ schema: shiprocketWebhookSchema }) body: ShiprocketWebhookPayload) {
    const r = await this.tracking.apply(courierUpdateFromWebhook(body));
    return { received: true, result: r.result, applied: r.applied };
  }
}
