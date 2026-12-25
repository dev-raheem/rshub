'use client';

import { formatINR, type CartView } from '@rshub/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, CircleCheck, Tag, TicketPercent, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { cn, formatDate } from '@/lib/utils';
import { friendlyError } from '../account/errors';
import { ak } from '../account/query-keys';
import { loginHref } from '../account/kit/require-auth';
import { describeCoupon, normalizeCoupons } from './cart-math';

/** Coupon entry + "available offers" for the cart (coupons are applied server-side to the user's cart). */
export function CouponBox({ cart, signedIn }: { cart: CartView; signedIn: boolean }) {
  const qc = useQueryClient();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showOffers, setShowOffers] = useState(false);

  const offers = useQuery({
    queryKey: ak.availableCoupons,
    queryFn: () => api<unknown>('/coupons/available').then(normalizeCoupons),
    staleTime: 5 * 60_000,
  });

  const onCart = (next: CartView) => {
    qc.setQueryData(qk.cart, next);
    void qc.invalidateQueries({ queryKey: ['cart'] });
  };

  const apply = useMutation({
    mutationFn: (c: string) => api<CartView>('/cart/coupon', { method: 'POST', body: { code: c.trim().toUpperCase() } }),
    onSuccess: (next) => {
      onCart(next);
      setCode('');
      setError(null);
      if (next.coupon?.applied) toast.success(`Coupon ${next.coupon.code} applied · you save ${formatINR(next.coupon.discountPaise)}`);
      else if (next.coupon?.message) setError(next.coupon.message);
    },
    onError: (err) => setError(friendlyError(err, 'That coupon could not be applied.')),
  });

  const remove = useMutation({
    mutationFn: () => api<CartView>('/cart/coupon', { method: 'DELETE' }),
    onSuccess: (next) => {
      onCart(next);
      toast.success('Coupon removed');
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  const coupon = cart.coupon;
  const list = offers.data ?? [];

  return (
    <Card className="p-5">
      <h2 className="flex items-center gap-2 text-sm font-bold text-navy-900">
        <TicketPercent className="size-[18px] text-accent-500" aria-hidden />
        Coupons & offers
      </h2>

      {coupon && (
        <div
          className={cn(
            'mt-3 flex items-start gap-3 rounded-xl border px-3 py-2.5',
            coupon.applied ? 'border-green-200 bg-success-50' : 'border-amber-200 bg-warning-50',
          )}
        >
          {coupon.applied ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-green-700" aria-hidden /> : <Tag className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden />}
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-bold tracking-wide text-navy-900">{coupon.code}</p>
            <p className={coupon.applied ? 'text-green-800' : 'text-amber-800'}>
              {coupon.applied ? `You save ${formatINR(coupon.discountPaise)}` : (coupon.message ?? 'This coupon doesn’t apply to your cart right now.')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => remove.mutate()}
            disabled={remove.isPending}
            className="rounded-lg p-1 text-gray-500 hover:bg-white/70 hover:text-navy-900 disabled:opacity-50"
            aria-label={`Remove coupon ${coupon.code}`}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      )}

      {signedIn ? (
        <form
          className="mt-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim().length < 3) return setError('Enter a valid coupon code');
            apply.mutate(code);
          }}
        >
          <label htmlFor="coupon-code" className="sr-only">
            Coupon code
          </label>
          <div className="flex gap-2">
            <Input
              id="coupon-code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase().replace(/\s/g, ''));
                if (error) setError(null);
              }}
              placeholder="Enter coupon code"
              maxLength={32}
              autoComplete="off"
              aria-invalid={!!error}
              aria-describedby={error ? 'coupon-code-error' : undefined}
              className="uppercase placeholder:normal-case"
            />
            <Button type="submit" variant="secondary" className="h-11" loading={apply.isPending && apply.variables === code} disabled={!code || apply.isPending}>
              Apply
            </Button>
          </div>
          {error && (
            <p id="coupon-code-error" role="alert" className="mt-1.5 text-xs font-medium text-danger-500">
              {error}
            </p>
          )}
        </form>
      ) : (
        <p className="mt-3 text-sm text-gray-600">
          <Link href={loginHref('/cart')} className="font-semibold text-brand-600 hover:underline">
            Sign in
          </Link>{' '}
          to apply coupons and see your best price.
        </p>
      )}

      {list.length > 0 && (
        <div className="mt-4 border-t border-gray-100 pt-3">
          <button
            type="button"
            onClick={() => setShowOffers((v) => !v)}
            aria-expanded={showOffers}
            className="flex w-full items-center justify-between text-sm font-semibold text-brand-700"
          >
            {list.length} {list.length === 1 ? 'offer' : 'offers'} available
            <ChevronDown className={cn('size-4 transition-transform', showOffers && 'rotate-180')} aria-hidden />
          </button>
          {showOffers && (
            <ul className="mt-3 space-y-2.5">
              {list.map((o) => {
                const active = coupon?.applied && coupon.code === o.code;
                return (
                  <li key={o.code} className="rounded-xl border border-dashed border-gray-300 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="inline-block rounded-md bg-accent-50 px-2 py-0.5 text-xs font-bold tracking-wider text-accent-700">{o.code}</p>
                        <p className="mt-1.5 text-sm font-semibold text-navy-900">{o.label || describeCoupon(o, formatINR)}</p>
                        {o.description && <p className="mt-0.5 text-xs text-gray-600">{o.description}</p>}
                        <p className="mt-1 text-xs text-gray-500">
                          {[o.firstOrderOnly ? 'First order only' : null, o.endsAt ? `Valid till ${formatDate(o.endsAt)}` : null].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      {active ? (
                        <span className="text-xs font-semibold text-success-500">Applied</span>
                      ) : signedIn ? (
                        <Button size="sm" variant="subtle" loading={apply.isPending && apply.variables === o.code} disabled={apply.isPending} onClick={() => apply.mutate(o.code)}>
                          Apply
                        </Button>
                      ) : (
                        <Button size="sm" variant="subtle" asChild>
                          <Link href={loginHref('/cart')}>Sign in</Link>
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
