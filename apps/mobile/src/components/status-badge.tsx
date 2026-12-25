import { type OrderStatus, STATUS_LABELS } from '@rshub/shared';

import { Badge } from './ui/badge';

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const tone =
    status === 'DELIVERED' || status === 'REFUNDED'
      ? 'success'
      : status === 'CANCELLED' || status === 'PAYMENT_FAILED'
        ? 'danger'
        : status === 'PENDING_PAYMENT' || status.startsWith('RETURN') || status === 'REFUND_INITIATED'
          ? 'warning'
          : 'primary';
  return <Badge label={STATUS_LABELS[status]} tone={tone} />;
}
