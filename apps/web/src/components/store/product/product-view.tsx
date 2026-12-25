'use client';

import type { ProductDetail, ProductVariant } from '@rshub/shared';
import { formatINR } from '@rshub/shared';
import { BadgeCheck, Heart, RotateCcw, ShieldCheck, ShoppingCart, Store, Zap } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Price } from '@/components/ui/price';
import { QuantityStepper } from '@/components/ui/quantity';
import { RatingPill } from '@/components/ui/rating';
import { useAddToCart } from '@/hooks/use-cart';
import { useSession } from '@/hooks/use-session';
import { useToggleWishlist, useWishlistIds } from '@/hooks/use-wishlist';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { sinceLabel } from '../lib/format';
import { recentlyViewed } from '../lib/local-lists';
import { brandHref, ROUTES, storeHref } from '../lib/routes';
import { isLightColor } from '../lib/swatch';
import { chooseOption, imagesForVariant, initialVariant, optionState, selectionOf, stockMessage, type OptionName } from '../lib/variants';
import { DeliveryCheck } from './delivery-check';
import { Gallery } from './gallery';
import { Offers } from './offers';
import { ShareButton } from './share-button';

function OptionPicker({
  product,
  name,
  selected,
  onPick,
}: {
  product: ProductDetail;
  name: OptionName;
  selected: ProductVariant | null;
  onPick: (v: ProductVariant) => void;
}) {
  const option = product.options.find((o) => o.name === name);
  if (!option || option.values.length === 0) return null;
  const sel = selectionOf(selected);
  const current = sel[name];
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-navy-900">
        {name === 'color' ? 'Colour' : 'Size'}
        {current && <span className="font-normal text-gray-600">: {current}</span>}
      </legend>
      <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={name === 'color' ? 'Colour' : 'Size'}>
        {option.values.map((v) => {
          const state = optionState(product.variants, name, v.value, sel);
          const active = (current ?? '').toLowerCase() === v.value.toLowerCase();
          const disabled = state === 'unavailable';
          const pick = () => {
            const next = chooseOption(product.variants, sel, name, v.value);
            if (next) onPick(next);
          };
          if (name === 'color') {
            const hex = v.hex ?? null;
            return (
              <button
                key={v.value}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={`${v.value}${state === 'out-of-stock' ? ' (out of stock)' : ''}`}
                title={v.value}
                disabled={disabled}
                onClick={pick}
                className={cn(
                  'relative flex h-11 items-center gap-2 rounded-xl border-2 py-1 pr-3 pl-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                  active ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-gray-200 text-navy-800 hover:border-gray-400',
                  state === 'out-of-stock' && 'text-gray-400',
                )}
              >
                <span
                  className={cn('size-7 rounded-lg', hex && isLightColor(hex) ? 'ring-1 ring-gray-300' : 'ring-1 ring-black/5', !hex && 'bg-gradient-to-br from-pink-300 via-amber-200 to-sky-300')}
                  style={hex ? { backgroundColor: hex } : undefined}
                  aria-hidden
                />
                <span className={cn(state === 'out-of-stock' && 'line-through')}>{v.value}</span>
              </button>
            );
          }
          return (
            <button
              key={v.value}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={`Size ${v.value}${state === 'out-of-stock' ? ' (out of stock)' : state === 'unavailable' ? ' (not available in this colour)' : ''}`}
              disabled={disabled}
              onClick={pick}
              className={cn(
                'h-11 min-w-12 rounded-xl border-2 px-3 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:border-dashed disabled:text-gray-300',
                active ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-gray-200 text-navy-800 hover:border-gray-400',
                state === 'out-of-stock' && !active && 'text-gray-400 line-through',
              )}
            >
              {v.value}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Pick-up label for variant-specific attributes other than colour/size. */
function variantExtras(v: ProductVariant | null): string | null {
  if (!v) return null;
  const extra = Object.entries(v.attributes ?? {}).filter(([k]) => !['color', 'colour', 'size'].includes(k.toLowerCase()));
  if (!extra.length) return v.title && !v.color && !v.size ? v.title : null;
  return extra.map(([k, val]) => `${k}: ${val}`).join(' · ');
}

/**
 * Interactive product hero: gallery + buy box. The selected variant drives price, stock, images and
 * the `?variant=` URL param (kept in sync with history.replaceState, no server round trip).
 */
export function ProductView({ product, freeShippingThresholdPaise }: { product: ProductDetail; freeShippingThresholdPaise: number | null }) {
  const router = useRouter();
  const search = useSearchParams();
  const { user, isLoading: sessionLoading } = useSession();
  const wishlist = useWishlistIds();
  const toggleWishlist = useToggleWishlist();
  const add = useAddToCart();
  const [variant, setVariant] = useState<ProductVariant | null>(() => initialVariant(product.variants, search.get('variant')));
  const [qty, setQty] = useState(1);
  const [buying, setBuying] = useState(false);

  const images = useMemo(() => imagesForVariant(product.images, variant?.id), [product.images, variant?.id]);
  const price = variant?.pricePaise ?? product.pricePaise;
  const mrp = variant?.mrpPaise ?? product.mrpPaise;
  const stock = stockMessage(variant ?? (product.inStock ? ({ inStock: true, availableQty: 10 } as ProductVariant) : null));
  const inStock = variant ? variant.inStock && variant.availableQty > 0 : product.inStock;
  const maxQty = Math.max(1, Math.min(10, variant?.availableQty ?? 10));
  const saved = wishlist.has(product.id);
  const extras = variantExtras(variant);

  // record the view: guests keep ids locally; signed-in users get server history via an authenticated hit
  useEffect(() => {
    if (sessionLoading) return;
    if (!user) recentlyViewed.add(product.id);
    else void api(`/products/${encodeURIComponent(product.slug)}`).catch(() => undefined);
  }, [sessionLoading, user, product.id, product.slug]);

  // show the mobile sticky bar offset for floating widgets
  useEffect(() => {
    document.documentElement.dataset.bottomBar = '1';
    return () => {
      delete document.documentElement.dataset.bottomBar;
    };
  }, []);

  const pick = (v: ProductVariant) => {
    setVariant(v);
    setQty((q) => Math.min(q, Math.max(1, Math.min(10, v.availableQty))));
    const url = new URL(window.location.href);
    url.searchParams.set('variant', v.id);
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  };

  const variantId = variant?.id ?? product.defaultVariantId;
  const addToCart = () => add.mutate({ variantId, quantity: qty });
  const buyNow = async () => {
    setBuying(true);
    try {
      await add.mutateAsync({ variantId, quantity: qty });
      router.push(ROUTES.checkout);
    } catch {
      setBuying(false);
    }
  };

  const cta = (
    <div className="flex gap-2.5">
      <button
        type="button"
        onClick={addToCart}
        disabled={!inStock || add.isPending}
        className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-accent-500 bg-white text-sm font-bold text-accent-600 transition-colors hover:bg-accent-50 disabled:border-gray-200 disabled:text-gray-400 sm:text-base"
      >
        <ShoppingCart className="size-5" aria-hidden />
        Add to cart
      </button>
      <button
        type="button"
        onClick={() => void buyNow()}
        disabled={!inStock || buying}
        className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-accent-500 text-sm font-bold text-white shadow-sm transition-colors hover:bg-accent-600 disabled:bg-gray-200 disabled:text-gray-400 sm:text-base"
      >
        <Zap className="size-5 fill-current" aria-hidden />
        {buying ? 'Please wait…' : 'Buy now'}
      </button>
    </div>
  );

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-10">
        <div className="lg:sticky lg:top-36 lg:self-start">
          <Gallery images={images} title={product.title} badge={product.discountPercent >= 10 ? `${product.discountPercent}% OFF` : null} />
        </div>

        <div className="min-w-0 space-y-5">
          <div>
            {product.brand && (
              <Link href={brandHref(product.brand.slug)} className="text-sm font-semibold tracking-wide text-brand-600 uppercase hover:underline">
                {product.brand.name}
              </Link>
            )}
            <div className="mt-1 flex items-start gap-3">
              <h1 className="flex-1 font-display text-xl leading-snug font-extrabold text-navy-900 sm:text-2xl">{product.title}</h1>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => toggleWishlist.mutate({ productId: product.id, inWishlist: saved })}
                  aria-pressed={saved}
                  aria-label={saved ? 'Remove from wishlist' : 'Add to wishlist'}
                  className="flex size-10 items-center justify-center rounded-full border border-gray-200 text-gray-500 transition-colors hover:border-danger-500 hover:text-danger-500"
                >
                  <Heart className={cn('size-5', saved && 'fill-danger-500 text-danger-500')} aria-hidden />
                </button>
                <ShareButton title={product.title} className="flex size-10 items-center justify-center rounded-full border border-gray-200 text-gray-500 transition-colors hover:border-brand-600 hover:text-brand-600" />
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {product.ratingCount > 0 ? (
                <a href="#reviews" className="rounded-md hover:opacity-80">
                  <RatingPill value={product.ratingAvg} count={product.ratingCount} />
                </a>
              ) : (
                <span className="text-xs text-gray-500">No ratings yet</span>
              )}
              {product.badges.slice(0, 2).map((b) => (
                <span key={b} className="rounded-md bg-navy-900 px-2 py-0.5 text-[0.7rem] font-semibold text-white">
                  {b}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-gray-50/80 p-4">
            {product.discountPercent >= 20 && <p className="mb-1 text-xs font-bold tracking-wide text-accent-600 uppercase">Special price</p>}
            <Price pricePaise={price} mrpPaise={mrp} size="xl" />
            <p className="mt-1 text-xs text-gray-500">Inclusive of all taxes</p>
            {freeShippingThresholdPaise !== null && (
              <p className="mt-2 text-xs text-gray-600">
                {product.freeDelivery || price >= freeShippingThresholdPaise ? (
                  <span className="font-semibold text-success-500">Free delivery</span>
                ) : (
                  <>Free delivery on orders above {formatINR(freeShippingThresholdPaise)}</>
                )}
              </p>
            )}
          </div>

          <Offers />

          {(product.options.length > 0 || extras) && (
            <div className="space-y-4">
              <OptionPicker product={product} name="color" selected={variant} onPick={pick} />
              <OptionPicker product={product} name="size" selected={variant} onPick={pick} />
              {extras && <p className="text-sm text-gray-600">{extras}</p>}
              {product.options.length === 0 && product.variants.length > 1 && (
                <fieldset>
                  <legend className="text-sm font-semibold text-navy-900">Variant</legend>
                  <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Variant">
                    {product.variants.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        role="radio"
                        aria-checked={v.id === variant?.id}
                        onClick={() => pick(v)}
                        className={cn(
                          'h-11 rounded-xl border-2 px-3 text-sm font-semibold',
                          v.id === variant?.id ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-gray-200 text-navy-800 hover:border-gray-400',
                          !v.inStock && 'text-gray-400 line-through',
                        )}
                      >
                        {v.title ?? v.sku}
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}
            </div>
          )}

          <div className="space-y-4">
            <p
              className={cn(
                'text-sm font-semibold',
                stock.tone === 'success' && 'text-success-500',
                stock.tone === 'warning' && 'text-accent-600',
                stock.tone === 'danger' && 'text-danger-500',
              )}
              role="status"
            >
              {stock.text}
            </p>
            {inStock && (
              <div className="flex items-center gap-3">
                <span id="qty-label" className="text-sm font-semibold text-navy-900">
                  Quantity
                </span>
                <QuantityStepper value={qty} onChange={(v) => setQty(Math.max(1, Math.min(maxQty, v)))} max={maxQty} />
              </div>
            )}
            <div className="hidden sm:block">{cta}</div>
          </div>

          <DeliveryCheck productId={product.id} productCod={product.isCodAvailable} />

          <ul className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
            <li className="flex items-center gap-2 rounded-xl border border-gray-100 p-3">
              <RotateCcw className="size-5 shrink-0 text-brand-600" aria-hidden />
              <span className="leading-tight text-navy-800">
                {product.isReturnable ? `${product.returnWindowDays}-day return` : 'Not returnable'}
                <span className="block text-xs text-gray-500">{product.isReturnable ? 'Easy returns' : 'See policy'}</span>
              </span>
            </li>
            <li className="flex items-center gap-2 rounded-xl border border-gray-100 p-3">
              <ShieldCheck className="size-5 shrink-0 text-brand-600" aria-hidden />
              <span className="leading-tight text-navy-800">
                {product.warranty ? 'Warranty' : 'Secure payments'}
                <span className="block text-xs text-gray-500">{product.warranty ?? 'UPI, cards, net banking'}</span>
              </span>
            </li>
            <li className="flex items-center gap-2 rounded-xl border border-gray-100 p-3">
              <BadgeCheck className="size-5 shrink-0 text-brand-600" aria-hidden />
              <span className="leading-tight text-navy-800">
                {product.isCodAvailable ? 'Cash on Delivery' : 'Prepaid only'}
                <span className="block text-xs text-gray-500">{product.isCodAvailable ? 'Where available' : 'Pay online'}</span>
              </span>
            </li>
          </ul>

          {product.highlights.length > 0 && (
            <section aria-labelledby="hl-h">
              <h2 id="hl-h" className="text-sm font-bold text-navy-900">
                Highlights
              </h2>
              <ul className="mt-2 space-y-1.5">
                {product.highlights.map((h, i) => (
                  <li key={i} className="flex gap-2 text-sm text-gray-700">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-600" aria-hidden />
                    {h}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="seller-h" className="flex items-center gap-3 rounded-2xl border border-gray-100 p-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Store className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="seller-h" className="text-xs text-gray-500">
                Sold by
              </h2>
              <Link href={storeHref(product.seller.slug)} className="block truncate text-sm font-bold text-navy-900 hover:text-brand-700">
                {product.seller.storeName}
              </Link>
              <p className="text-xs text-gray-500">
                {product.seller.ratingAvg !== null && product.seller.ratingAvg > 0 ? `${product.seller.ratingAvg.toFixed(1)}★ seller rating · ` : ''}
                {sinceLabel(product.seller.joinedAt) && `On RSHUB since ${sinceLabel(product.seller.joinedAt)}`}
              </p>
            </div>
            <Link href={storeHref(product.seller.slug)} className="shrink-0 text-sm font-semibold text-brand-600 hover:underline">
              Visit store
            </Link>
          </section>
        </div>
      </div>

      {/* sticky mobile buy bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-100 bg-white/95 px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgb(10_22_51/0.25)] backdrop-blur sm:hidden">
        <div className="flex items-center gap-3">
          <div className="shrink-0">
            <p className="text-base leading-tight font-extrabold text-navy-900">{formatINR(price)}</p>
            {mrp > price && <p className="text-[0.7rem] text-gray-400 line-through">{formatINR(mrp)}</p>}
          </div>
          <div className="flex-1">{cta}</div>
        </div>
      </div>
    </>
  );
}
