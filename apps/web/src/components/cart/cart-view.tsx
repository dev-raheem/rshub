'use client';

import { formatINR, type CartLine, type CartView as CartData } from '@rshub/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Heart, Lock, ShieldCheck, ShoppingBag, Store, Trash2, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Price } from '@/components/ui/price';
import { QuantityStepper } from '@/components/ui/quantity';
import { Skeleton } from '@/components/ui/skeleton';
import { SmartImage } from '@/components/ui/smart-image';
import { useCart, useUpdateCartLine } from '@/hooks/use-cart';
import { useSession } from '@/hooks/use-session';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { cn } from '@/lib/utils';
import { friendlyError } from '../account/errors';
import { Alert } from '../account/kit/alert';
import { loginHref } from '../account/kit/require-auth';
import { blockingLines, isLineShort, isLineUnavailable, lineMaxQty } from './cart-math';
import { CouponBox } from './coupon-box';
import { FreeShippingBar } from './free-shipping-bar';
import { PriceSummaryRows } from './price-summary';

export function CartView() {
  const cart = useCart();
  const { user } = useSession();

  if (cart.isPending) return <CartSkeleton />;
  if (cart.isError) {
    return (
      <div className="container-page py-10">
        <ErrorState title="We couldn’t load your cart" description={friendlyError(cart.error)} onRetry={() => void cart.refetch()} />
      </div>
    );
  }
  const data = cart.data;
  if (!data.items.length) {
    return (
      <div className="container-page py-8 sm:py-12">
        <Card className="mx-auto max-w-2xl">
          <EmptyState
            icon={<ShoppingBag />}
            title="Your cart is empty"
            description="Looks like you haven’t added anything yet. Explore today’s deals and find something you’ll love."
            action={
              <div className="flex flex-wrap justify-center gap-3">
                <Button asChild size="lg">
                  <Link href="/">Start shopping</Link>
                </Button>
                {user ? (
                  <Button asChild size="lg" variant="outline">
                    <Link href="/wishlist">View wishlist</Link>
                  </Button>
                ) : (
                  <Button asChild size="lg" variant="outline">
                    <Link href={loginHref('/cart')}>Sign in to see your saved cart</Link>
                  </Button>
                )}
              </div>
            }
          />
        </Card>
      </div>
    );
  }

  return <CartContent data={data} signedIn={!!user} refreshing={cart.isFetching} />;
}

function CartContent({ data, signedIn, refreshing }: { data: CartData; signedIn: boolean; refreshing: boolean }) {
  const router = useRouter();
  const blocking = blockingLines(data.items);
  const canCheckout = data.summary.itemCount > 0 && blocking.length === 0;
  const goCheckout = () => router.push(signedIn ? '/checkout' : loginHref('/checkout'));
  const units = data.items.reduce((s, l) => s + l.quantity, 0);

  return (
    <div className="container-page pt-6 pb-28 sm:pt-8 lg:pb-12">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl">Shopping cart</h1>
          <p className="mt-1 text-sm text-gray-600">
            {units} {units === 1 ? 'item' : 'items'} in your cart
          </p>
        </div>
        <Link href="/" className="text-sm font-semibold text-brand-600 hover:underline">
          Continue shopping
        </Link>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-6">
        <div className="space-y-4">
          {data.warnings.length > 0 && (
            <Alert tone="warning" title="Some things changed since you last looked">
              <ul className="list-disc space-y-0.5 pl-4">
                {data.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </Alert>
          )}
          <FreeShippingBar summary={data.summary} />
          <Card className={cn('divide-y divide-gray-100 transition-opacity', refreshing && 'opacity-80')}>
            {data.items.map((line) => (
              <CartLineRow key={line.id} line={line} signedIn={signedIn} />
            ))}
          </Card>
          {!signedIn && (
            <Alert
              tone="info"
              title="Your cart is saved on this device"
              action={
                <Button asChild size="sm" variant="secondary">
                  <Link href={loginHref('/cart')}>Sign in</Link>
                </Button>
              }
            >
              Sign in to keep it across devices, apply coupons and check out.
            </Alert>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24" aria-label="Order summary">
          <CouponBox cart={data} signedIn={signedIn} />
          <Card className="p-5">
            <h2 className="mb-2 text-xs font-bold tracking-wider text-gray-500 uppercase">Price details</h2>
            <PriceSummaryRows summary={data.summary} coupon={data.coupon} />
            {blocking.length > 0 && (
              <p className="mt-4 flex gap-2 rounded-xl bg-warning-50 px-3 py-2 text-sm text-amber-900">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                Remove or update {blocking.length === 1 ? 'the unavailable item' : `${blocking.length} unavailable items`} to continue.
              </p>
            )}
            <Button size="lg" fullWidth className="mt-4 hidden lg:inline-flex" disabled={!canCheckout} onClick={goCheckout}>
              <Lock className="size-4" aria-hidden />
              Place order
            </Button>
            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-gray-500">
              <ShieldCheck className="size-3.5 text-success-500" aria-hidden />
              Safe and secure payments · Easy returns
            </p>
          </Card>
        </aside>
      </div>

      {/* Mobile checkout bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(10,22,51,0.08)] backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-display text-lg leading-tight font-extrabold text-navy-900 tabular-nums">{formatINR(data.summary.totalPaise)}</p>
            {data.summary.savingsPaise > 0 ? (
              <p className="text-xs font-semibold text-success-500">You save {formatINR(data.summary.savingsPaise)}</p>
            ) : (
              <p className="text-xs text-gray-500">Inclusive of all taxes</p>
            )}
          </div>
          <Button size="lg" disabled={!canCheckout} onClick={goCheckout} className="px-7">
            Place order
          </Button>
        </div>
      </div>
    </div>
  );
}

function CartLineRow({ line, signedIn }: { line: CartLine; signedIn: boolean }) {
  const update = useUpdateCartLine();
  const qc = useQueryClient();
  const router = useRouter();
  const unavailable = isLineUnavailable(line);
  const short = isLineShort(line);
  const href = `/p/${line.slug}`;

  const remove = () =>
    update.mutate(
      { lineId: line.id, variantId: line.variantId, quantity: 0 },
      { onSuccess: () => toast.success(`Removed “${line.title}” from your cart`) },
    );

  const saveForLater = useMutation({
    mutationFn: async () => {
      await api('/wishlist', { method: 'POST', body: { productId: line.productId } });
      return api<CartData>(`/cart/items/${line.id}`, { method: 'DELETE' });
    },
    onSuccess: (cart) => {
      if (cart) qc.setQueryData(qk.cart, cart);
      void qc.invalidateQueries({ queryKey: ['cart'] });
      void qc.invalidateQueries({ queryKey: ['wishlist'] });
      toast.success('Moved to your wishlist');
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  const busy = update.isPending || saveForLater.isPending;

  return (
    <article className={cn('flex gap-4 p-4 sm:p-5', busy && 'opacity-70')} aria-busy={busy || undefined}>
      <Link href={href} className="relative size-24 shrink-0 overflow-hidden rounded-xl border border-gray-100 bg-gray-50 sm:size-28" tabIndex={-1} aria-hidden>
        <SmartImage src={line.imageUrl} alt="" fill sizes="112px" className={cn('object-contain p-1.5', unavailable && 'opacity-50 grayscale')} />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <h3 className="line-clamp-2 text-sm leading-snug font-semibold text-navy-900 sm:text-[0.95rem]">
              <Link href={href} className="hover:text-brand-700">
                {line.title}
              </Link>
            </h3>
            {line.variantTitle && <p className="mt-0.5 text-xs text-gray-500">{line.variantTitle}</p>}
            <p className="mt-1 flex items-center gap-1 text-xs text-gray-500">
              <Store className="size-3.5" aria-hidden />
              Sold by <span className="font-medium text-gray-700">{line.sellerName}</span>
            </p>
          </div>
          <div className="shrink-0 sm:text-right">
            <Price pricePaise={line.unitPricePaise} mrpPaise={line.unitMrpPaise} className="sm:justify-end" />
            {line.quantity > 1 && <p className="mt-0.5 text-xs text-gray-500">Line total {formatINR(line.lineTotalPaise)}</p>}
          </div>
        </div>

        {unavailable ? (
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-danger-50 px-2 py-1 text-xs font-semibold text-red-700">
            <TriangleAlert className="size-3.5" aria-hidden /> Currently out of stock
          </p>
        ) : short ? (
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-warning-50 px-2 py-1 text-xs font-semibold text-amber-800">
            <TriangleAlert className="size-3.5" aria-hidden /> Only {line.availableQty} left: reduce the quantity to continue
          </p>
        ) : (
          !line.isCodAvailable && <p className="mt-2 text-xs text-gray-500">Cash on Delivery not available for this item</p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          {!unavailable && (
            <QuantityStepper
              value={line.quantity}
              max={Math.max(line.quantity > lineMaxQty(line) ? line.quantity : 1, lineMaxQty(line))}
              disabled={busy}
              onChange={(q) => update.mutate({ lineId: line.id, variantId: line.variantId, quantity: q })}
            />
          )}
          <button
            type="button"
            onClick={() => (signedIn ? saveForLater.mutate() : router.push(loginHref('/cart')))}
            disabled={busy}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-1 text-sm font-semibold text-navy-800 hover:text-brand-700 disabled:opacity-50"
          >
            <Heart className="size-4" aria-hidden />
            Save for later
          </button>
          <button
            type="button"
            onClick={remove}
            disabled={busy}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-1 text-sm font-semibold text-gray-600 hover:text-danger-500 disabled:opacity-50"
          >
            <Trash2 className="size-4" aria-hidden />
            Remove
          </button>
        </div>
      </div>
    </article>
  );
}

export function CartSkeleton() {
  return (
    <div className="container-page py-8" aria-busy="true" aria-label="Loading your cart">
      <Skeleton className="h-8 w-52" />
      <Skeleton className="mt-2 h-4 w-32" />
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <Skeleton className="h-16 w-full rounded-2xl" />
          <div className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex gap-4 p-5">
                <Skeleton className="size-24 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/3" />
                  <Skeleton className="h-5 w-24" />
                  <Skeleton className="h-9 w-40" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-4">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}
