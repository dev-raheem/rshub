import { Injectable } from '@nestjs/common';
import { ORDER_STATUSES, type OrderDetail, type OrderSummary, type Paginated } from '@rshub/shared';
import { z } from 'zod';
import { AppException } from '../../common/errors/app-exception.js';
import { pageQuerySchema, paginated, skipTake } from '../../common/http/pagination.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { orderDetailInclude, orderSummarySelect, toOrderDetail, toOrderSummary } from './order-view.js';

export const orderListQuerySchema = pageQuerySchema.extend({
  status: z.enum(ORDER_STATUSES).optional(),
});
export type OrderListQuery = z.infer<typeof orderListQuerySchema>;

/** Read models for customer orders (OrderDetail / OrderSummary exactly as in @rshub/shared). */
@Injectable()
export class OrderViewService {
  constructor(private readonly prisma: PrismaService) {}

  /** Order detail; when `userId` is given the order must belong to that user (404 otherwise). */
  async detail(orderId: string, userId?: string): Promise<OrderDetail> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, ...(userId ? { userId } : {}) },
      include: orderDetailInclude,
    });
    if (!order) throw AppException.notFound('Order');
    const productIds = [...new Set(order.items.map((i) => i.productId))];
    const reviews = productIds.length
      ? await this.prisma.review.findMany({ where: { userId: order.userId, productId: { in: productIds } }, select: { productId: true } })
      : [];
    return toOrderDetail(order, { reviewedProductIds: new Set(reviews.map((r) => r.productId)) });
  }

  async list(userId: string, q: OrderListQuery): Promise<Paginated<OrderSummary>> {
    const where: Prisma.OrderWhereInput = { userId, ...(q.status ? { status: q.status } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({ where, select: orderSummarySelect, orderBy: [{ placedAt: 'desc' }, { id: 'desc' }], ...skipTake(q) }),
      this.prisma.order.count({ where }),
    ]);
    return paginated(rows.map(toOrderSummary), total, q);
  }
}
