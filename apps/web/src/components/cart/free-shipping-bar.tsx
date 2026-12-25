import { formatINR, type PriceSummary } from '@rshub/shared';
import { Truck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { freeShippingProgress } from './cart-math';

export function FreeShippingBar({ summary, className }: { summary: PriceSummary; className?: string }) {
  const p = freeShippingProgress(summary);
  if (p.hidden) return null;
  return (
    <div className={cn('rounded-2xl border border-gray-200/80 bg-white px-4 py-3.5 shadow-card', className)}>
      <p className="flex items-center gap-2 text-sm text-navy-900">
        <Truck className={cn('size-[18px] shrink-0', p.unlocked ? 'text-success-500' : 'text-brand-600')} aria-hidden />
        {p.unlocked ? (
          <span>
            <strong className="text-success-500">Yay! You’ve unlocked FREE delivery</strong> on this order.
          </span>
        ) : (
          <span>
            Add <strong>{formatINR(p.remainingPaise)}</strong> more to get <strong className="text-success-500">FREE delivery</strong>
          </span>
        )}
      </p>
      <div
        className="mt-2.5 h-2 overflow-hidden rounded-full bg-gray-100"
        role="progressbar"
        aria-label="Progress towards free delivery"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={p.percent}
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-500', p.unlocked ? 'bg-success-500' : 'bg-gradient-to-r from-brand-500 to-accent-500')}
          style={{ width: `${p.percent}%` }}
        />
      </div>
    </div>
  );
}
