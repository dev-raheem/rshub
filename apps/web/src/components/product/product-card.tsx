'use client';

import type { ProductCard as ProductCardData } from '@rshub/shared';
import { Heart, ShoppingCart, Truck } from 'lucide-react';
import Link from 'next/link';
import { useAddToCart } from '@/hooks/use-cart';
import { useToggleWishlist, useWishlistIds } from '@/hooks/use-wishlist';
import { cn } from '@/lib/utils';
import { Price } from '../ui/price';
import { RatingPill } from '../ui/rating';
import { SmartImage } from '../ui/smart-image';

/**
 * The storefront product tile used everywhere (listings, rails, wishlist, recommendations, AI).
 * Image (hover swap) · wishlist · badges · title · rating · price/MRP/discount · delivery · add to cart.
 */
export function ProductCard({ product, priority = false, className }: { product: ProductCardData; priority?: boolean; className?: string }) {
  const wishlist = useWishlistIds();
  const toggle = useToggleWishlist();
  const add = useAddToCart();
  const saved = wishlist.has(product.id);
  const href = `/p/${product.slug}`;

  return (
    <article className={cn('group relative flex flex-col rounded-2xl border border-gray-100 bg-white p-2.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-gray-200 hover:shadow-card-hover sm:p-3', className)}>
      <div className="relative aspect-square overflow-hidden rounded-xl bg-gray-50">
        <Link href={href} aria-label={product.title} className="block size-full">
          <SmartImage
            src={product.imageUrl}
            alt={product.title}
            fill
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
            priority={priority}
            className={cn('object-contain p-2 transition-opacity duration-300', product.hoverImageUrl && 'group-hover:opacity-0')}
          />
          {product.hoverImageUrl && (
            <SmartImage src={product.hoverImageUrl} alt="" fill sizes="20vw" className="object-contain p-2 opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
          )}
        </Link>
        <div className="pointer-events-none absolute top-2 left-2 flex flex-col gap-1">
          {product.discountPercent >= 10 && <span className="rounded-md bg-accent-500 px-1.5 py-0.5 text-[0.65rem] font-bold text-white">{product.discountPercent}% OFF</span>}
          {product.badges.filter((b) => b !== 'Hot Deal').slice(0, 1).map((b) => (
            <span key={b} className="rounded-md bg-navy-900/85 px-1.5 py-0.5 text-[0.65rem] font-semibold text-white">{b}</span>
          ))}
        </div>
        <button
          type="button"
          onClick={() => toggle.mutate({ productId: product.id, inWishlist: saved })}
          aria-label={saved ? 'Remove from wishlist' : 'Add to wishlist'}
          aria-pressed={saved}
          className="absolute top-2 right-2 flex size-9 items-center justify-center rounded-full bg-white/95 shadow-sm transition-transform hover:scale-110"
        >
          <Heart className={cn('size-[18px]', saved ? 'fill-danger-500 text-danger-500' : 'text-gray-500')} />
        </button>
        {!product.inStock && (
          <div className="absolute inset-x-0 bottom-0 bg-navy-900/75 py-1.5 text-center text-xs font-semibold text-white">Out of stock</div>
        )}
      </div>

      <div className="mt-2.5 flex flex-1 flex-col px-0.5">
        {product.brand && <p className="text-[0.7rem] font-semibold tracking-wide text-gray-500 uppercase">{product.brand.name}</p>}
        <h3 className="mt-0.5 line-clamp-2 text-sm leading-snug font-medium text-navy-900">
          <Link href={href} className="hover:text-brand-700">
            {product.title}
          </Link>
        </h3>
        <RatingPill value={product.ratingAvg} count={product.ratingCount} className="mt-1.5" />
        <Price pricePaise={product.pricePaise} mrpPaise={product.mrpPaise} className="mt-1.5" />
        <p className="mt-1 flex items-center gap-1 text-[0.7rem] text-gray-500">
          <Truck className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{product.freeDelivery ? <span className="font-semibold text-success-500">Free delivery</span> : product.deliveryEstimate}</span>
        </p>
        <div className="mt-auto pt-2.5">
          <button
            type="button"
            disabled={!product.inStock || !product.defaultVariantId || add.isPending}
            onClick={() => add.mutate({ variantId: product.defaultVariantId })}
            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-accent-500 text-sm font-semibold text-accent-600 transition-colors hover:bg-accent-500 hover:text-white disabled:border-gray-200 disabled:text-gray-400 disabled:hover:bg-transparent"
          >
            <ShoppingCart className="size-4" aria-hidden />
            {product.inStock ? 'Add to cart' : 'Notify me'}
          </button>
        </div>
      </div>
    </article>
  );
}
