import type { Banner } from '@rshub/shared';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { SmartImage } from '@/components/ui/smart-image';
import { cn } from '@/lib/utils';
import { safeInternalHref } from '../lib/format';

/** Promotional banner tiles (HOME_STRIP banners). */
export function PromoStrip({ title, banners }: { title: string; banners: Banner[] }) {
  if (banners.length === 0) return null;
  return (
    <section aria-label={title || 'Promotions'}>
      {title && <h2 className="mb-4 text-xl font-extrabold text-navy-900 sm:text-2xl">{title}</h2>}
      <ul className={cn('grid gap-3 sm:gap-4', banners.length === 1 ? 'grid-cols-1' : banners.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3')}>
        {banners.map((b) => {
          const href = safeInternalHref(b.linkUrl);
          const tile = (
            <div className="relative aspect-[16/7] overflow-hidden rounded-2xl" style={{ backgroundColor: b.bgColor ?? '#142a6b' }}>
              <SmartImage src={b.imageUrl} alt="" fill sizes="(max-width: 640px) 100vw, 50vw" className="object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
              <div className="absolute inset-0 bg-gradient-to-r from-navy-950/75 to-transparent" aria-hidden />
              <div className="absolute inset-y-0 left-0 flex max-w-[75%] flex-col justify-center p-5">
                <p className="font-display text-lg leading-tight font-extrabold text-white sm:text-2xl">{b.title}</p>
                {b.subtitle && <p className="mt-1 line-clamp-2 text-sm text-gray-200">{b.subtitle}</p>}
                {href && (
                  <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-accent-300 group-hover:text-accent-200">
                    {b.ctaLabel || 'Explore'} <ArrowRight className="size-4" aria-hidden />
                  </span>
                )}
              </div>
            </div>
          );
          return (
            <li key={b.id}>
              {href ? (
                <Link href={href} className="group block rounded-2xl">
                  {tile}
                </Link>
              ) : (
                tile
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
