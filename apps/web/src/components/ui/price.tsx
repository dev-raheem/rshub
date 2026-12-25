import { discountPercent, formatINR } from '@rshub/shared';
import { cn } from '@/lib/utils';

/** Selling price + struck MRP + discount %, all from integer paise. */
export function Price({
  pricePaise,
  mrpPaise,
  size = 'md',
  className,
  showDiscount = true,
}: {
  pricePaise: number;
  mrpPaise?: number | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  showDiscount?: boolean;
}) {
  const off = mrpPaise ? discountPercent(mrpPaise, pricePaise) : 0;
  const main = { sm: 'text-sm', md: 'text-base', lg: 'text-xl', xl: 'text-3xl' }[size];
  return (
    <div className={cn('flex flex-wrap items-baseline gap-x-2 gap-y-0.5', className)}>
      <span className={cn('font-bold text-navy-900', main)}>{formatINR(pricePaise)}</span>
      {off > 0 && mrpPaise && (
        <>
          <span className={cn('text-gray-400 line-through', size === 'xl' ? 'text-base' : 'text-xs')}>
            <span className="sr-only">MRP </span>
            {formatINR(mrpPaise)}
          </span>
          {showDiscount && <span className={cn('font-semibold text-success-500', size === 'xl' ? 'text-base' : 'text-xs')}>{off}% off</span>}
        </>
      )}
    </div>
  );
}
