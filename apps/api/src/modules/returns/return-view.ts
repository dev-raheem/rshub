import { RETURN_STATUSES, type ReturnReason, type ReturnRequestView, type ReturnStatus } from '@rshub/shared';
import { z } from 'zod';
import { pageQuerySchema } from '../../common/http/pagination.js';
import type { Prisma } from '../../generated/prisma/client.js';

/** Return statuses that block a new request for the same item. */
export const OPEN_RETURN_STATUSES: ReturnStatus[] = ['REQUESTED', 'APPROVED', 'PICKED_UP', 'RECEIVED', 'REFUND_INITIATED'];

export const returnListQuerySchema = pageQuerySchema.extend({
  status: z.enum(RETURN_STATUSES).optional(),
});
export type ReturnListQuery = z.infer<typeof returnListQuerySchema>;

export const adminReturnListQuerySchema = returnListQuerySchema.extend({
  sellerId: z.string().min(1).max(64).optional(),
  orderId: z.string().min(1).max(64).optional(),
  orderNumber: z.string().trim().toUpperCase().max(40).optional(),
});
export type AdminReturnListQuery = z.infer<typeof adminReturnListQuerySchema>;

export const rejectReturnSchema = z.object({ reason: z.string().trim().min(3).max(500) });
export const pickedUpReturnSchema = z.object({ awb: z.string().trim().min(3).max(64).optional() });

export const returnViewInclude = {
  order: { select: { orderNumber: true, paymentMethod: true } },
  orderItem: { select: { title: true, variantTitle: true, sku: true, imageUrl: true, quantity: true, netPaise: true, status: true } },
  user: { select: { id: true, name: true } },
  seller: { select: { id: true, storeName: true } },
  refunds: { orderBy: { createdAt: 'desc' }, select: { id: true, amountPaise: true, status: true, method: true, processedAt: true } },
} satisfies Prisma.ReturnRequestInclude;

export type ReturnViewRow = Prisma.ReturnRequestGetPayload<{ include: typeof returnViewInclude }>;

/** Customer shape — exactly `ReturnRequestView` from @rshub/shared. */
export function toReturnRequestView(r: ReturnViewRow): ReturnRequestView {
  return {
    id: r.id,
    orderId: r.orderId,
    orderNumber: r.order.orderNumber,
    orderItemId: r.orderItemId,
    productTitle: r.orderItem.title,
    imageUrl: r.orderItem.imageUrl,
    quantity: r.quantity,
    reason: r.reason as ReturnReason,
    comment: r.comment,
    status: r.status as ReturnStatus,
    refundAmountPaise: r.refundAmountPaise,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

/** Seller / admin shape (GET /seller/returns, /admin/returns and their actions). */
export interface ManagedReturnView extends ReturnRequestView {
  variantTitle: string | null;
  sku: string;
  images: string[];
  paymentMethod: 'RAZORPAY' | 'COD';
  customer: { id: string; name: string };
  seller: { id: string; storeName: string };
  itemStatus: string;
  pickupAwb: string | null;
  resolutionNote: string | null;
  approvedAt: string | null;
  receivedAt: string | null;
  /** latest refund for this return, if any */
  refund: { id: string; amountPaise: number; status: 'PENDING' | 'PROCESSED' | 'FAILED'; method: 'RAZORPAY' | 'MANUAL'; processedAt: string | null } | null;
}

export function toManagedReturnView(r: ReturnViewRow): ManagedReturnView {
  const refund = r.refunds[0] ?? null;
  return {
    ...toReturnRequestView(r),
    variantTitle: r.orderItem.variantTitle,
    sku: r.orderItem.sku,
    images: r.images,
    paymentMethod: r.order.paymentMethod,
    customer: { id: r.user.id, name: r.user.name },
    seller: { id: r.seller.id, storeName: r.seller.storeName },
    itemStatus: r.orderItem.status,
    pickupAwb: r.pickupAwb,
    resolutionNote: r.resolutionNote,
    approvedAt: r.approvedAt?.toISOString() ?? null,
    receivedAt: r.receivedAt?.toISOString() ?? null,
    refund: refund
      ? {
          id: refund.id,
          amountPaise: refund.amountPaise,
          status: refund.status,
          method: refund.method === 'MANUAL' ? 'MANUAL' : 'RAZORPAY',
          processedAt: refund.processedAt?.toISOString() ?? null,
        }
      : null,
  };
}
