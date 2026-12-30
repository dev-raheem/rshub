'use client';

import type { Banner } from '@rshub/shared';
import useEmblaCarousel from 'embla-carousel-react';
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { cn, imageSrc } from '@/lib/utils';
import { safeInternalHref } from '../lib/format';

const AUTOPLAY_MS = 5500;

function BannerSlide({ banner, priority }: { banner: Banner; priority: boolean }) {
  const href = safeInternalHref(banner.linkUrl);
  const content = (
    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl sm:aspect-[21/8] sm:rounded-3xl" style={{ backgroundColor: banner.bgColor ?? '#0A1633' }}>
      <picture>
        {banner.mobileImageUrl && <source media="(max-width: 639px)" srcSet={banner.mobileImageUrl} />}
        <Image src={imageSrc(banner.imageUrl)} alt="" fill priority={priority} sizes="(max-width: 1320px) 100vw, 1320px" className="object-cover" />
      </picture>
      <div className="absolute inset-0 bg-gradient-to-r from-navy-950/80 via-navy-900/35 to-transparent" aria-hidden />
      <div className="absolute inset-y-0 left-0 flex max-w-[85%] flex-col justify-center p-5 sm:max-w-xl sm:p-10 lg:p-14">
        <h2 className="font-display text-xl leading-tight font-extrabold text-white sm:text-4xl lg:text-5xl">{banner.title}</h2>
        {banner.subtitle && <p className="mt-2 line-clamp-2 text-sm text-gray-200 sm:mt-3 sm:text-lg">{banner.subtitle}</p>}
        {href && (
          <span className="mt-4 inline-flex w-fit items-center gap-2 rounded-xl bg-accent-500 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors group-hover:bg-accent-600 sm:mt-6 sm:px-5 sm:py-2.5">
            {banner.ctaLabel || 'Shop now'} <ArrowRight className="size-4" aria-hidden />
          </span>
        )}
      </div>
    </div>
  );
  return href ? (
    <Link href={href} className="group block rounded-3xl" aria-label={`${banner.title}${banner.ctaLabel ? ` – ${banner.ctaLabel}` : ''}`}>
      {content}
    </Link>
  ) : (
    content
  );
}

/** Home hero: swipeable banner carousel with autoplay that pauses on hover, focus or when hidden. */
export function HeroCarousel({ banners, title }: { banners: Banner[]; title: string }) {
  const [emblaRef, embla] = useEmblaCarousel({ loop: banners.length > 1, align: 'start' });
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!embla) return;
    const onSelect = () => setIndex(embla.selectedScrollSnap());
    onSelect();
    embla.on('select', onSelect);
    embla.on('reInit', onSelect);
    return () => {
      embla.off('select', onSelect);
      embla.off('reInit', onSelect);
    };
  }, [embla]);

  const running = !!embla && banners.length > 1 && !hovered && !focused && !paused && !reducedMotion;
  useEffect(() => {
    if (!running || !embla) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') embla.scrollNext();
    }, AUTOPLAY_MS);
    return () => clearInterval(t);
  }, [running, embla, index]);

  const prev = useCallback(() => embla?.scrollPrev(), [embla]);
  const next = useCallback(() => embla?.scrollNext(), [embla]);

  if (banners.length === 0) return null;

  return (
    <section
      aria-roledescription="carousel"
      aria-label={title || 'Featured offers'}
      className="relative"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setFocused(false);
      }}
    >
      <div ref={emblaRef} className="overflow-hidden rounded-2xl sm:rounded-3xl">
        <div className="flex">
          {banners.map((b, i) => (
            <div
              key={b.id}
              className="min-w-0 shrink-0 grow-0 basis-full"
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${banners.length}`}
              aria-hidden={i !== index ? true : undefined}
              inert={i !== index ? true : undefined}
            >
              <BannerSlide banner={b} priority={i === 0} />
            </div>
          ))}
        </div>
      </div>
      {banners.length > 1 && (
        <>
          <button
            type="button"
            onClick={prev}
            aria-label="Previous slide"
            className="absolute top-1/2 left-3 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-navy-900 shadow-card transition hover:bg-white md:flex"
          >
            <ChevronLeft className="size-5" />
          </button>
          <button
            type="button"
            onClick={next}
            aria-label="Next slide"
            className="absolute top-1/2 right-3 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-navy-900 shadow-card transition hover:bg-white md:flex"
          >
            <ChevronRight className="size-5" />
          </button>
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-navy-950/40 px-2 py-1.5 backdrop-blur-sm sm:bottom-4">
            {banners.map((b, i) => (
              <button
                key={b.id}
                type="button"
                onClick={() => embla?.scrollTo(i)}
                aria-label={`Go to slide ${i + 1}`}
                aria-current={i === index ? 'true' : undefined}
                className={cn('h-1.5 rounded-full transition-all', i === index ? 'w-6 bg-white' : 'w-1.5 bg-white/50 hover:bg-white/80')}
              />
            ))}
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? 'Play slideshow' : 'Pause slideshow'}
              className="ml-1 flex size-5 items-center justify-center rounded-full text-white/90 hover:text-white"
            >
              {paused ? <Play className="size-3" /> : <Pause className="size-3" />}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
