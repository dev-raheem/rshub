import { Module } from '@nestjs/common';
import { InvoicesModule } from '../invoices/invoices.module.js';
import { AdminOrdersController } from './admin-orders.controller.js';
import { AdminOrdersService } from './admin-orders.service.js';
import { SellerOrdersController } from './seller-orders.controller.js';
import { SellerOrdersService } from './seller-orders.service.js';
import { ShipmentActionsService } from './shipment-actions.service.js';
import { ShippingController } from './shipping.controller.js';
import { CourierTrackingService } from './shipping/courier-tracking.service.js';
import { ManualShippingProvider } from './shipping/manual.provider.js';
import { ShippingService } from './shipping/shipping.service.js';
import { ShiprocketClient, ShiprocketHttp } from './shipping/shiprocket.client.js';
import { ShiprocketProvider } from './shipping/shiprocket.provider.js';
import { ShiprocketWebhookGuard } from './shipping/shiprocket-webhook.guard.js';

/**
 * Shipping & order fulfilment: seller order operations (accept → pack → ship → deliver, cancel),
 * admin order/shipment operations, PIN-code serviceability, shipping providers (manual, Shiprocket)
 * and courier tracking webhooks. GST invoices are issued at pack time via InvoicesModule.
 */
@Module({
  imports: [InvoicesModule],
  controllers: [SellerOrdersController, AdminOrdersController, ShippingController],
  providers: [
    ShipmentActionsService,
    SellerOrdersService,
    AdminOrdersService,
    ShippingService,
    ManualShippingProvider,
    ShiprocketHttp,
    ShiprocketClient,
    ShiprocketProvider,
    CourierTrackingService,
    ShiprocketWebhookGuard,
  ],
  exports: [ShippingService],
})
export class FulfilmentModule {}
