import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { AdminRefundsController } from './admin-refunds.controller.js';
import { PaymentExpiryJob } from './payment-expiry.job.js';
import { PaymentsController, RazorpayWebhookController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { RAZORPAY_GATEWAY, RazorpayGateway } from './razorpay.gateway.js';
import { RazorpayWebhookService } from './razorpay-webhook.service.js';
import { RefundsService } from './refunds.service.js';

/**
 * Razorpay + COD payments, refunds, the Razorpay webhook and the unpaid-order expiry job.
 * Routes: POST /payments/razorpay/verify, POST /orders/:id/pay, POST /webhooks/razorpay, /admin/refunds…
 * Services inject the gateway via the RAZORPAY_GATEWAY token so e2e tests can stub it.
 */
@Module({
  imports: [OrdersModule],
  controllers: [PaymentsController, RazorpayWebhookController, AdminRefundsController],
  providers: [
    RazorpayGateway,
    { provide: RAZORPAY_GATEWAY, useExisting: RazorpayGateway },
    PaymentsService,
    RefundsService,
    RazorpayWebhookService,
    PaymentExpiryJob,
  ],
  exports: [RAZORPAY_GATEWAY, PaymentsService, RefundsService, PaymentExpiryJob],
})
export class PaymentsModule {}
