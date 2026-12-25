import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Compact rating pill: ★ 4.3 (1,234) */
export function RatingPill({ value, count, className }: { value: number; count?: number; className?: string }) {
  if (!count) return null;
  const tone = value >= 4 ? 'bg-success-500' : value >= 3 ? 'bg-amber-500' : 'bg-danger-500';
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs text-gray-500', className)}>
      <span className={cn('inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-bold text-white', tone)}>
        {value.toFixed(1)} <Star className="size-3 fill-current" aria-hidden />
      </span>
      <span>({count.toLocaleString('en-IN')})</span>
      <span className="sr-only">{`Rated ${value.toFixed(1)} out of 5 from ${count} reviews`}</span>
    </span>
  );
}

/** Five-star display. */
export function Stars({ value, size = 16, className }: { value: number; size?: number; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-0.5', className)} role="img" aria-label={`${value.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, value - (i - 1)));
        return (
          <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
            <Star className="absolute inset-0 text-gray-300" style={{ width: size, height: size }} />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star className="fill-amber-400 text-amber-400" style={{ width: size, height: size }} />
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** Interactive star input for reviews. */
export function StarInput({ value, onChange, size = 28 }: { value: number; onChange: (v: number) => void; size?: number }) {
  return (
    <div className="flex gap-1" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((i) => (
        <button
          key={i}
          type="button"
          role="radio"
          aria-checked={value === i}
          aria-label={`${i} star${i > 1 ? 's' : ''}`}
          onClick={() => onChange(i)}
          className="rounded p-0.5 transition-transform hover:scale-110"
        >
          <Star style={{ width: size, height: size }} className={i <= value ? 'fill-amber-400 text-amber-400' : 'text-gray-300'} />
        </button>
      ))}
    </div>
  );
}
