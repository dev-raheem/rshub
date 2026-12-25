import type { BadgeTone } from '@/components/ui/badge';
import type {
  BusinessType,
  CommissionStatus,
  CouponStatus,
  DocStatus,
  InventoryReason,
  KycDocType,
  PayoutStatus,
  ProductStatus,
  ReturnStatus,
  SellerStatus,
} from './types';

export const BUSINESS_TYPE_LABELS: Record<BusinessType, string> = {
  INDIVIDUAL: 'Individual',
  PROPRIETORSHIP: 'Sole proprietorship',
  PARTNERSHIP: 'Partnership firm',
  LLP: 'Limited liability partnership (LLP)',
  PRIVATE_LIMITED: 'Private limited company',
  PUBLIC_LIMITED: 'Public limited company',
};

export const DOC_TYPE_LABELS: Record<KycDocType, string> = {
  PAN: 'PAN card',
  GSTIN_CERT: 'GST registration certificate',
  CANCELLED_CHEQUE: 'Cancelled cheque / bank proof',
  ADDRESS_PROOF: 'Address proof',
  OTHER: 'Other document',
};

export const DOC_STATUS_LABELS: Record<DocStatus | 'MISSING', string> = {
  PENDING: 'Under review',
  APPROVED: 'Verified',
  REJECTED: 'Rejected',
  MISSING: 'Not uploaded',
};

export const SELLER_STATUS_LABELS: Record<SellerStatus, string> = {
  DRAFT: 'Draft',
  PENDING_REVIEW: 'Under review',
  APPROVED: 'Approved',
  REJECTED: 'Changes needed',
  SUSPENDED: 'Suspended',
};

export const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
  DRAFT: 'Draft',
  PENDING_REVIEW: 'In review',
  ACTIVE: 'Live',
  REJECTED: 'Rejected',
  ARCHIVED: 'Archived',
};

export const RETURN_STATUS_LABELS: Record<ReturnStatus, string> = {
  REQUESTED: 'Requested',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  PICKED_UP: 'Picked up',
  RECEIVED: 'Received',
  REFUND_INITIATED: 'Refund initiated',
  REFUNDED: 'Refunded',
  CANCELLED: 'Withdrawn',
};

export const COMMISSION_STATUS_LABELS: Record<CommissionStatus, string> = {
  PENDING: 'Pending delivery / return window',
  ELIGIBLE: 'Eligible for payout',
  IN_PAYOUT: 'In payout',
  PAID: 'Paid',
  REVERSED: 'Reversed',
};

export const PAYOUT_STATUS_LABELS: Record<PayoutStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Awaiting approval',
  APPROVED: 'Approved',
  PAID: 'Paid',
  CANCELLED: 'Cancelled',
};

export const COUPON_STATUS_LABELS: Record<CouponStatus, string> = {
  ACTIVE: 'Active',
  UPCOMING: 'Scheduled',
  EXPIRED: 'Expired',
  INACTIVE: 'Deactivated',
  EXHAUSTED: 'Fully used',
};

export const INVENTORY_REASON_LABELS: Record<InventoryReason, string> = {
  INITIAL: 'Initial stock',
  RESTOCK: 'Restock',
  ADJUSTMENT: 'Adjustment',
  ORDER: 'Order',
  ORDER_CANCELLED: 'Order cancelled',
  ORDER_EXPIRED: 'Payment expired',
  RETURN: 'Return received',
};

/** Badge tone for any seller-panel status (orders, products, returns, settlements, coupons…). */
export function toneFor(status: string): BadgeTone {
  switch (status) {
    case 'ACTIVE':
    case 'APPROVED':
    case 'DELIVERED':
    case 'PAID':
    case 'ELIGIBLE':
    case 'REFUNDED':
    case 'RECEIVED':
      return 'success';
    case 'REJECTED':
    case 'CANCELLED':
    case 'SUSPENDED':
    case 'REVERSED':
    case 'EXPIRED':
    case 'PAYMENT_FAILED':
      return 'danger';
    case 'PENDING_REVIEW':
    case 'PENDING':
    case 'REQUESTED':
    case 'CONFIRMED':
    case 'PENDING_APPROVAL':
    case 'RETURN_REQUESTED':
    case 'UPCOMING':
    case 'EXHAUSTED':
      return 'warning';
    case 'PROCESSING':
    case 'PACKED':
    case 'SHIPPED':
    case 'OUT_FOR_DELIVERY':
    case 'IN_PAYOUT':
    case 'PICKED_UP':
    case 'REFUND_INITIATED':
    case 'RETURN_APPROVED':
      return 'brand';
    default:
      return 'neutral';
  }
}
