import { cn } from '@/lib/utils';

/**
 * RSHUB logo system. The mark is a shopping bag carrying a "hub" — an orange node linked to
 * three points — on a Royal Blue tile: everything you need, connected in one place.
 */
export function LogoMark({ className, title = 'RSHUB' }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn('size-9 shrink-0', className)} role="img" aria-label={title}>
      <defs>
        <linearGradient id="rshub-g" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#3563E6" />
          <stop offset="1" stopColor="#1538A8" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill="url(#rshub-g)" />
      <path d="M19 18.5v-2.6a5 5 0 0 1 10 0v2.6" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M12.8 18.5h22.4l-1.7 17.3a3 3 0 0 1-3 2.7H17.5a3 3 0 0 1-3-2.7z" fill="#fff" />
      <g stroke="#FF7A1A" strokeWidth="1.8" strokeLinecap="round">
        <path d="M24 27.6 18.6 31.6M24 27.6l5.4 4M24 27.6v-5.2" />
      </g>
      <circle cx="24" cy="27.6" r="3.4" fill="#FF7A1A" />
      <circle cx="18.4" cy="31.8" r="1.7" fill="#1E4DD8" />
      <circle cx="29.6" cy="31.8" r="1.7" fill="#1E4DD8" />
      <circle cx="24" cy="22.2" r="1.7" fill="#1E4DD8" />
    </svg>
  );
}

export function Logo({
  className,
  theme = 'light',
  surface,
  showTagline = false,
}: {
  className?: string;
  theme?: 'light' | 'dark';
  /** product surface label shown as a pill, e.g. "Admin" or "Seller" */
  surface?: string;
  showTagline?: boolean;
}) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="flex flex-col leading-none">
        <span className="flex items-center gap-2">
          <span className={cn('font-display text-[1.45rem] font-extrabold tracking-tight', theme === 'dark' ? 'text-white' : 'text-navy-900')}>
            RS<span className="text-accent-500">HUB</span>
          </span>
          {surface && (
            <span className={cn('rounded-md px-1.5 py-0.5 text-[0.65rem] font-bold tracking-wider uppercase', theme === 'dark' ? 'bg-white/15 text-white' : 'bg-brand-50 text-brand-700')}>
              {surface}
            </span>
          )}
        </span>
        {showTagline && <span className={cn('mt-1 text-[0.68rem] font-medium', theme === 'dark' ? 'text-gray-300' : 'text-gray-500')}>Har Zaroorat, Ek Hi Hub!</span>}
      </span>
    </span>
  );
}
