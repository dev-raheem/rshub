import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { cancelOrderSchema, zId, type OrderDetail, type OrderSummary, type Paginated } from '@rshub/shared';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser } from '../../common/auth/decorators.js';
import { orderListQuerySchema, OrderViewService, type OrderListQuery } from './order-view.service.js';
import { OrdersService } from './orders.service.js';

/** The signed-in customer's own orders. Other users' orders are always 404. */
@ApiTags('orders')
@Controller('orders')
export class OrdersController {
  constructor(
    private readonly views: OrderViewService,
    private readonly orders: OrdersService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query({ schema: orderListQuerySchema }) q: OrderListQuery): Promise<Paginated<OrderSummary>> {
    return this.views.list(user.id, q);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id', { schema: zId }) id: string): Promise<OrderDetail> {
    return this.views.detail(id, user.id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: zId }) id: string,
    @Body({ schema: cancelOrderSchema }) body: z.infer<typeof cancelOrderSchema>,
  ): Promise<OrderDetail> {
    return this.orders.cancel(user, id, body);
  }
}
