'use client';

import type { CartView, Paginated, ProductCard } from '@rshub/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart, ShoppingCart, Trash2, Truck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';
import { Price } from '@/components/ui/price';
import { RatingPill } from '@/components/ui/rating';
import { ProductGridSkeleton } from '@/components/ui/skeleton';
import { SmartImage } from '@/components/ui/smart-image';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { cn } from '@/lib/utils';
import { errorCode, friendlyError } from './errors';
import { plural } from './format';
import { RequireAuth } from './kit/require-auth';
import { PageHeader } from './kit/page-header';

const PAGE_SIZE = 20;

export function WishlistView() {
  return (
    <div className="container-page py-6 sm:py-8">
      <RequireAuth fallback={<WishlistSkeleton />}>{() => <WishlistContent />}</RequireAuth>
    </div>
  );
}

function WishlistSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading wishlist">
      <div className="skeleton mb-6 h-8 w-48 rounded-lg" />
      <ProductGridSkeleton count={10} />
    </div>
  );
}

function WishlistContent() {
  const qc = useQueryClient();
  const router = useRouter();
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: qk.wishlist(page),
    queryFn: () => api<Paginated<ProductCard>>('/wishlist', { query: { page, pageSize: PAGE_SIZE } }),
    placeholderData: keepPreviousData,
  });

  const afterChange = (productId: string) => {
    qc.setQueryData<string[]>(qk.wishlistIds, (prev) => prev?.filter((id) => id !== productId));
    void qc.invalidateQueries({ queryKey: ['wishlist'] });
    // step back a page when the last item on a page goes away
    if (q.data && q.data.items.length === 1 && page > 1) setPage(page - 1);
  };

  const remove = useMutation({
    mutationFn: (productId: string) => api(`/wishlist/${encodeURIComponent(productId)}`, { method: 'DELETE' }),
    onSuccess: (_d, productId) => {
      afterChange(productId);
      toast.success('Removed from your wishlist');
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  const move = useMutation({
    mutationFn: (productId: string) => api<CartView>(`/wishlist/${encodeURIComponent(productId)}/move-to-cart`, { method: 'POST' }),
    onSuccess: (cart, productId) => {
      qc.setQueryData(qk.cart, cart);
      void qc.invalidateQueries({ queryKey: ['cart'] });
      afterChange(productId);
      toast.success('Moved to your cart', { action: { label: 'View cart', onClick: () => router.push('/cart') } });
    },
    onError: (err) => {
      if (errorCode(err) === 'OUT_OF_STOCK') toast.error('This product is out of stock right now. We’ll keep it in your wishlist.');
      else toast.error(friendlyError(err));
    },
  });

  const busyId = (remove.isPending && remove.variables) || (move.isPending && move.variables) || null;

  if (q.isPending) return <WishlistSkeleton />;
  if (q.isError) {
    return (
      <>
        <PageHeader title="My wishlist" />
        <ErrorState title="We couldn’t load your wishlist" description={friendlyError(q.error)} onRetry={() => void q.refetch()} />
      </>
    );
  }

  const { items, total, totalPages } = q.data;
  return (
    <>
      <PageHeader
        title="My wishlist"
        description={total > 0 ? `${plural(total, 'saved product')}. Prices and stock are live.` : 'Save products you love and come back to them anytime.'}
        action={
          total > 0 && (
            <Button asChild variant="outline" size="sm">
              <Link href="/cart">
                <ShoppingCart className="size-4" aria-hidden /> Go to cart
              </Link>
            </Button>
          )
        }
      />
      {items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Heart />}
            title="Your wishlist is empty"
            description="Tap the heart on any product to save it here. We’ll keep track of price drops and stock for you."
            action={
              <Button asChild>
                <Link href="/">Start shopping</Link>
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <ul className={cn('grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5', q.isPlaceholderData && 'opacity-60')}>
            {items.map((p, i) => (
              <li key={p.id}>
                <WishlistTile
                  product={p}
                  priority={i < 5}
                  busy={busyId === p.id}
                  onRemove={() => remove.mutate(p.id)}
                  onMove={() => move.mutate(p.id)}
                />
              </li>
            ))}
          </ul>
          <Pagination className="mt-8" page={page} totalPages={totalPages} onPage={setPage} />
        </>
      )}
    </>
  );
}

function WishlistTile({ product, priority, busy, onRemove, onMove }: { product: ProductCard; priority: boolean; busy: boolean; onRemove: () => void; onMove: () => void }) {
  const href = `/p/${product.slug}`;
  return (
    <article className="group flex h-full flex-col rounded-2xl border border-gray-100 bg-white p-2.5 transition-all hover:-translate-y-0.5 hover:border-gray-200 hover:shadow-card-hover sm:p-3">
      <div className="relative aspect-square overflow-hidden rounded-xl bg-gray-50">
        <Link href={href} aria-label={product.title} className="block size-full">
          <SmartImage src={product.imageUrl} alt={product.title} fill priority={priority} sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw" className="object-contain p-2" />
        </Link>
        {product.discountPercent >= 10 && (
          <span className="pointer-events-none absolute top-2 left-2 rounded-md bg-accent-500 px-1.5 py-0.5 text-[0.65rem] font-bold text-white">{product.discountPercent}% OFF</span>
        )}
        <button
          type="button"
          onClick={onRemove}
          disabled={busy}
          aria-label={`Remove ${product.title} from wishlist`}
          className="absolute top-2 right-2 flex size-9 items-center justify-center rounded-full bg-white/95 text-gray-500 shadow-sm transition-colors hover:text-danger-500 disabled:opacity-50"
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
        {!product.inStock && <div className="absolute inset-x-0 bottom-0 bg-navy-900/75 py-1.5 text-center text-xs font-semibold text-white">Out of stock</div>}
      </div>
      <div className="mt-2.5 flex flex-1 flex-col px-0.5">
        {product.brand && <p className="text-[0.7rem] font-semibold tracking-wide text-gray-500 uppercase">{product.brand.name}</p>}
        <h2 className="mt-0.5 line-clamp-2 text-sm leading-snug font-medium text-navy-900">
          <Link href={href} className="hover:text-brand-700">
            {product.title}
          </Link>
        </h2>
        <RatingPill value={product.ratingAvg} count={product.ratingCount} className="mt-1.5" />
        <Price pricePaise={product.pricePaise} mrpPaise={product.mrpPaise} className="mt-1.5" />
        <p className="mt-1 flex items-center gap-1 text-[0.7rem] text-gray-500">
          <Truck className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{product.freeDelivery ? <span className="font-semibold text-success-500">Free delivery</span> : product.deliveryEstimate}</span>
        </p>
        <div className="mt-auto pt-2.5">
          <Button size="sm" fullWidth onClick={onMove} disabled={!product.inStock || busy} className="h-9">
            <ShoppingCart className="size-4" aria-hidden /> {product.inStock ? 'Move to cart' : 'Out of stock'}
          </Button>
        </div>
      </div>
    </article>
  );
}
