import { STATUS_LABELS, type OrderStatus } from '@rshub/shared';
import { Badge, statusTone, type BadgeTone } from '@/components/ui/badge';
import { humanize } from '../lib/format';

const EXTRA_TONES: Record<string, BadgeTone> = {
  ELIGIBLE: 'brand',
  IN_PAYOUT: 'brand',
  REVERSED: 'neutral',
  UPCOMING: 'brand',
  EXPIRED: 'neutral',
  INACTIVE: 'neutral',
  EXHAUSTED: 'neutral',
  ARCHIVED: 'neutral',
  COMPLETED: 'success',
  CONFIRMED: 'brand',
  PROCESSING: 'brand',
  PACKED: 'brand',
  RETURN_APPROVED: 'warning',
  RETURNED: 'neutral',
  REFUND_INITIATED: 'warning',
  PICKED_UP: 'brand',
  RECEIVED: 'brand',
  CLOSED: 'neutral',
  DELETED: 'neutral',
  PARTIALLY_REFUNDED: 'warning',
  AUTHORIZED: 'brand',
  CREATED: 'neutral',
  LIVE: 'success',
};

/** Status pill with RSHUB tones; order statuses use the shared customer-facing labels. */
export function StatusBadge({ status, label, className }: { status: string; label?: string; className?: string }) {
  const base = statusTone(status);
  const tone = base === 'neutral' ? (EXTRA_TONES[status] ?? 'neutral') : base;
  const text = label ?? (STATUS_LABELS as Record<string, string>)[status as OrderStatus] ?? humanize(status);
  return (
    <Badge tone={tone} className={className}>
      <span aria-hidden className="size-1.5 rounded-full bg-current opacity-70" />
      {text}
    </Badge>
  );
}
