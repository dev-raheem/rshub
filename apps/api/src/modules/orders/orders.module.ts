import { Module } from '@nestjs/common';
import { OrderViewService } from './order-view.service.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';

/**
 * Customer orders: GET /orders, GET /orders/:id, POST /orders/:id/cancel.
 * (POST /orders lives in CheckoutModule; POST /orders/:id/pay in PaymentsModule.)
 * Exports OrderViewService — the OrderDetail/OrderSummary read model used by checkout and payments.
 */
@Module({
  controllers: [OrdersController],
  providers: [OrderViewService, OrdersService],
  exports: [OrderViewService, OrdersService],
})
export class OrdersModule {}
