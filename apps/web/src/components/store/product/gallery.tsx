'use client';

import type { ProductImage } from '@rshub/shared';
import useEmblaCarousel from 'embla-carousel-react';
import { ChevronLeft, ChevronRight, Expand, X, ZoomIn, ZoomOut } from 'lucide-react';
import { Dialog as D } from 'radix-ui';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { SmartImage } from '@/components/ui/smart-image';
import { cn } from '@/lib/utils';

/**
 * Product gallery: swipeable main image (embla), thumbnails, arrow-key navigation, a hover lens
 * with a magnified panel on desktop, and a fullscreen zoom viewer (tap to zoom) on every device.
 */
export function Gallery({ images, title, badge }: { images: ProductImage[]; title: string; badge?: string | null }) {
  const [emblaRef, embla] = useEmblaCarousel({ loop: false });
  const [index, setIndex] = useState(0);
  const [lens, setLens] = useState<{ x: number; y: number } | null>(null);
  const [viewer, setViewer] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const list = images.length ? images : [{ id: 'none', url: '', alt: title, variantId: null }];
  const current = list[Math.min(index, list.length - 1)]!;

  useEffect(() => {
    if (!embla) return;
    const onSelect = () => setIndex(embla.selectedScrollSnap());
    embla.on('select', onSelect);
    embla.on('reInit', onSelect);
    return () => {
      embla.off('select', onSelect);
      embla.off('reInit', onSelect);
    };
  }, [embla]);

  // a new image set (variant change) starts from the first image
  const key = list.map((i) => i.id).join('|');
  const [prevKey, setPrevKey] = useState(key);
  if (key !== prevKey) {
    setPrevKey(key);
    setIndex(0);
  }
  useEffect(() => {
    embla?.reInit();
    embla?.scrollTo(0, true);
  }, [key, embla]);

  const go = useCallback((i: number) => embla?.scrollTo(Math.max(0, Math.min(list.length - 1, i))), [embla, list.length]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      go(index + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(index - 1);
    }
  };

  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!current.url || !window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 1024px)').matches) return;
    const r = e.currentTarget.getBoundingClientRect();
    setLens({ x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) });
  };

  return (
    <div className="flex flex-col-reverse gap-3 lg:flex-row" onKeyDown={onKey}>
      {list.length > 1 && (
        <ul className="no-scrollbar flex gap-2 overflow-x-auto lg:max-h-[560px] lg:w-[72px] lg:flex-col lg:overflow-y-auto" aria-label="Product images">
          {list.map((img, i) => (
            <li key={img.id} className="shrink-0">
              <button
                type="button"
                onClick={() => go(i)}
                onMouseEnter={() => go(i)}
                aria-label={`Show image ${i + 1} of ${list.length}`}
                aria-current={i === index}
                className={cn(
                  'relative block size-16 overflow-hidden rounded-xl border-2 bg-white transition-colors lg:size-[68px]',
                  i === index ? 'border-brand-600' : 'border-gray-100 hover:border-gray-300',
                )}
              >
                <SmartImage src={img.url} alt="" fill sizes="68px" className="object-contain p-1" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="relative min-w-0 flex-1">
        <div
          ref={stageRef}
          className="relative overflow-hidden rounded-2xl border border-gray-100 bg-white"
          role="region"
          aria-roledescription="carousel"
          aria-label={`${title} images`}
          tabIndex={0}
          onMouseMove={onMove}
          onMouseLeave={() => setLens(null)}
        >
          <div ref={emblaRef} className="overflow-hidden">
            <div className="flex">
              {list.map((img, i) => (
                <div key={img.id} className="relative aspect-square min-w-0 shrink-0 grow-0 basis-full" aria-hidden={i !== index}>
                  <button type="button" className="relative block size-full cursor-zoom-in" onClick={() => setViewer(true)} tabIndex={i === index ? 0 : -1} aria-label="Open full-screen image viewer">
                    <SmartImage
                      src={img.url}
                      alt={img.alt ?? `${title} – image ${i + 1}`}
                      fill
                      priority={i === 0}
                      sizes="(max-width: 1024px) 100vw, 560px"
                      className="object-contain p-4 sm:p-6"
                    />
                  </button>
                </div>
              ))}
            </div>
          </div>
          {lens && (
            <span
              className="pointer-events-none absolute hidden size-1/3 -translate-x-1/2 -translate-y-1/2 rounded-lg border border-brand-300 bg-brand-100/30 lg:block"
              style={{ left: `${Math.max(16.66, Math.min(83.33, lens.x * 100))}%`, top: `${Math.max(16.66, Math.min(83.33, lens.y * 100))}%` }}
              aria-hidden
            />
          )}
          {badge && <span className="absolute top-3 left-3 rounded-lg bg-accent-500 px-2 py-1 text-xs font-bold text-white">{badge}</span>}
          <button
            type="button"
            onClick={() => setViewer(true)}
            className="absolute right-3 bottom-3 flex size-10 items-center justify-center rounded-full bg-white/95 text-navy-800 shadow-card hover:text-brand-700"
            aria-label="View full screen"
          >
            <Expand className="size-4" />
          </button>
          {list.length > 1 && (
            <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5 lg:hidden" aria-hidden>
              {list.map((img, i) => (
                <span key={img.id} className={cn('h-1.5 rounded-full transition-all', i === index ? 'w-5 bg-brand-600' : 'w-1.5 bg-gray-300')} />
              ))}
            </div>
          )}
        </div>

        {/* magnified panel over the buy box (desktop hover) */}
        {lens && current.url && (
          <div
            className="pointer-events-none absolute top-0 left-[calc(100%+1.5rem)] z-20 hidden aspect-square w-full rounded-2xl border border-gray-100 bg-white bg-no-repeat shadow-pop lg:block"
            style={{ backgroundImage: `url("${current.url.replace(/"/g, '%22')}")`, backgroundSize: '300%', backgroundPosition: `${lens.x * 100}% ${lens.y * 100}%` }}
            aria-hidden
          />
        )}
      </div>

      <ZoomViewer open={viewer} onOpenChange={setViewer} images={list} start={index} title={title} />
    </div>
  );
}

function ZoomViewer({ open, onOpenChange, images, start, title }: { open: boolean; onOpenChange: (o: boolean) => void; images: ProductImage[]; start: number; title: string }) {
  const [i, setI] = useState(start);
  const [zoom, setZoom] = useState(false);
  const [origin, setOrigin] = useState('50% 50%');
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setI(start);
      setZoom(false);
    }
  }
  const img = images[i]!;
  const move = (d: number) => {
    setZoom(false);
    setI((x) => (x + d + images.length) % images.length);
  };
  const touch = useRef<number | null>(null);

  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-white data-[state=open]:animate-fade-in" />
        <D.Content
          className="fixed inset-0 z-50 flex flex-col outline-none"
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') move(1);
            if (e.key === 'ArrowLeft') move(-1);
          }}
        >
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
            <D.Title className="truncate text-sm font-semibold text-navy-900">{title}</D.Title>
            <D.Description className="sr-only">Full-screen product images. Tap the image to zoom.</D.Description>
            <div className="flex items-center gap-1">
              <span className="mr-2 text-sm text-gray-500 tabular-nums">
                {i + 1} / {images.length}
              </span>
              <button type="button" onClick={() => setZoom((z) => !z)} className="rounded-lg p-2 text-navy-800 hover:bg-gray-100" aria-label={zoom ? 'Zoom out' : 'Zoom in'}>
                {zoom ? <ZoomOut className="size-5" /> : <ZoomIn className="size-5" />}
              </button>
              <D.Close className="rounded-lg p-2 text-navy-800 hover:bg-gray-100" aria-label="Close viewer">
                <X className="size-5" />
              </D.Close>
            </div>
          </div>
          <div
            className="relative flex-1 overflow-hidden"
            onTouchStart={(e) => (touch.current = e.touches[0]?.clientX ?? null)}
            onTouchEnd={(e) => {
              const startX = touch.current;
              const endX = e.changedTouches[0]?.clientX;
              touch.current = null;
              if (zoom || startX === null || endX === undefined) return;
              if (Math.abs(endX - startX) > 50) move(endX < startX ? 1 : -1);
            }}
          >
            <button
              type="button"
              className={cn('relative block size-full', zoom ? 'cursor-zoom-out' : 'cursor-zoom-in')}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setOrigin(`${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`);
                setZoom((z) => !z);
              }}
              aria-label={zoom ? 'Zoom out' : 'Zoom in'}
            >
              <span className="absolute inset-0 transition-transform duration-200" style={{ transform: zoom ? 'scale(2.5)' : 'none', transformOrigin: origin }}>
                <SmartImage src={img.url} alt={img.alt ?? title} fill sizes="100vw" className="object-contain p-4" />
              </span>
            </button>
            {images.length > 1 && !zoom && (
              <>
                <button type="button" onClick={() => move(-1)} aria-label="Previous image" className="absolute top-1/2 left-3 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white shadow-card">
                  <ChevronLeft className="size-5" />
                </button>
                <button type="button" onClick={() => move(1)} aria-label="Next image" className="absolute top-1/2 right-3 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white shadow-card">
                  <ChevronRight className="size-5" />
                </button>
              </>
            )}
          </div>
          {images.length > 1 && (
            <ul className="no-scrollbar flex justify-center gap-2 overflow-x-auto border-t border-gray-100 p-3">
              {images.map((im, j) => (
                <li key={im.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setZoom(false);
                      setI(j);
                    }}
                    aria-label={`Image ${j + 1}`}
                    aria-current={j === i}
                    className={cn('relative block size-14 overflow-hidden rounded-lg border-2', j === i ? 'border-brand-600' : 'border-gray-100')}
                  >
                    <SmartImage src={im.url} alt="" fill sizes="56px" className="object-contain p-0.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
