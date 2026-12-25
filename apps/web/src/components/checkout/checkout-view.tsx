'use client';

import { formatINR, type Address, type CartView, type CheckoutQuote, type PaymentMethod, type PlaceOrderResponse, type SessionUser } from '@rshub/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, Check, CreditCard, Lock, MapPin, Pencil, Plus, ShieldCheck, ShoppingBag, Truck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { SmartImage } from '@/components/ui/smart-image';
import { Spinner } from '@/components/ui/spinner';
import { useCart } from '@/hooks/use-cart';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { cn } from '@/lib/utils';
import { AddressBlock } from '../account/address-card';
import { AddressFormDialog } from '../account/address-form-dialog';
import { friendlyError } from '../account/errors';
import { Alert } from '../account/kit/alert';
import { RequireAuth } from '../account/kit/require-auth';
import { ak } from '../account/query-keys';
import { PriceSummaryRows } from '../cart/price-summary';
import { clearIdempotencyKey, getOrCreateIdempotencyKey, rememberDeliveryEstimate, sessionStore } from './idempotency';
import { classifyPlaceOrderError, type PlaceOrderProblem } from './place-order-errors';
import { useRazorpayPayment } from './use-razorpay-payment';

export function CheckoutPage() {
  return <RequireAuth fallback={<CheckoutSkeleton />}>{(user) => <Checkout user={user} />}</RequireAuth>;
}

type Step = 1 | 2 | 3;

function Checkout({ user }: { user: SessionUser }) {
  const router = useRouter();
  const qc = useQueryClient();
  const cart = useCart();
  const addresses = useQuery({ queryKey: qk.addresses, queryFn: () => api<Address[]>('/me/addresses') });

  const [chosenAddressId, setChosenAddressId] = useState<string | null>(null);
  const [chosenMethod, setChosenMethod] = useState<PaymentMethod | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [addressDialog, setAddressDialog] = useState<{ open: boolean; address: Address | null }>({ open: false, address: null });
  const [problem, setProblem] = useState<PlaceOrderProblem | null>(null);
  const [placedOrderId, setPlacedOrderId] = useState<string | null>(null);
  const razorpay = useRazorpayPayment();

  const list = addresses.data ?? [];
  const address = list.find((a) => a.id === chosenAddressId) ?? list.find((a) => a.isDefault) ?? list[0] ?? null;
  const currentStep: Step = step ?? (address ? 2 : 1);

  const quote = useQuery({
    queryKey: ak.checkoutQuote({ addressId: address?.id ?? null, paymentMethod: chosenMethod }),
    queryFn: () =>
      api<CheckoutQuote>('/checkout/quote', {
        method: 'POST',
        body: { ...(address ? { addressId: address.id } : {}), ...(chosenMethod ? { paymentMethod: chosenMethod } : {}) },
      }),
    enabled: !!cart.data?.items.length && !placedOrderId,
    placeholderData: keepPreviousData,
    staleTime: 0,
  });

  const q = quote.data;
  const method: PaymentMethod | null = chosenMethod ?? (q ? (q.razorpayEnabled ? 'RAZORPAY' : q.codAllowed ? 'COD' : null) : null);
  const methodInvalid = !!q && ((method === 'COD' && !q.codAllowed) || (method === 'RAZORPAY' && !q.razorpayEnabled));

  const removeCoupon = useMutation({
    mutationFn: () => api<CartView>('/cart/coupon', { method: 'DELETE' }),
    onSuccess: (c) => {
      qc.setQueryData(qk.cart, c);
      void qc.invalidateQueries({ queryKey: ['checkout'] });
      setProblem(null);
      toast.success('Coupon removed');
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  const place = useMutation({
    mutationFn: async () => {
      if (!address || !method || !q) throw new Error('Choose a delivery address and payment method first.');
      const idempotencyKey = getOrCreateIdempotencyKey(sessionStore());
      return api<PlaceOrderResponse>('/orders', {
        method: 'POST',
        idempotencyKey,
        body: { addressId: address.id, paymentMethod: method, expectedTotalPaise: q.summary.totalPaise },
      });
    },
    onSuccess: async (res) => {
      // the order exists now: a new attempt must use a new key
      clearIdempotencyKey(sessionStore());
      setPlacedOrderId(res.order.id);
      setProblem(null);
      rememberDeliveryEstimate(res.order.id, q?.deliveryEstimate);
      void qc.invalidateQueries({ queryKey: ['cart'] });
      void qc.invalidateQueries({ queryKey: ['orders'] });
      if (res.order.paymentMethod === 'COD' || !res.payment) {
        if (res.order.paymentMethod === 'COD') router.replace(`/orders/${res.order.id}/success`);
        else router.replace(`/pay/${res.order.id}`);
        return;
      }
      const outcome = await razorpay.pay(res.order.id, res.payment);
      if (outcome === 'error') router.replace(`/pay/${res.order.id}`);
    },
    onError: (err) => {
      const p = classifyPlaceOrderError(err);
      setProblem(p);
      if (p.kind === 'PRICE_CHANGED' || p.kind === 'COUPON_INVALID' || p.kind === 'COD_UNAVAILABLE') void quote.refetch();
      if (p.kind === 'OUT_OF_STOCK' || p.kind === 'CART_EMPTY') void qc.invalidateQueries({ queryKey: ['cart'] });
      if (p.kind === 'ADDRESS') void addresses.refetch();
      if (p.kind === 'OTHER') toast.error(p.message);
    },
  });

  if (placedOrderId) {
    return (
      <div className="container-page flex min-h-[50vh] flex-col items-center justify-center gap-4 py-16 text-center" role="status">
        <Spinner className="size-9 text-brand-600" />
        <p className="font-display text-lg font-bold text-navy-900">
          {razorpay.phase === 'verifying' ? 'Confirming your payment…' : razorpay.phase === 'awaiting' ? 'Complete your payment in the secure Razorpay window' : 'Finalising your order…'}
        </p>
        <p className="max-w-md text-sm text-gray-600">Please don’t close or refresh this page.</p>
      </div>
    );
  }

  if (cart.isPending || addresses.isPending) return <CheckoutSkeleton />;
  if (cart.isError) return <PageError message={friendlyError(cart.error)} onRetry={() => void cart.refetch()} />;
  if (addresses.isError) return <PageError message={friendlyError(addresses.error)} onRetry={() => void addresses.refetch()} />;

  const items = cart.data.items;
  if (!items.length) {
    return (
      <div className="container-page py-12">
        <Card className="mx-auto max-w-2xl">
          <EmptyState
            icon={<ShoppingBag />}
            title="Your cart is empty"
            description="Add items to your cart to check out."
            action={
              <Button asChild size="lg">
                <Link href="/">Continue shopping</Link>
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  const ready = !!address && !!method && !!q && !methodInvalid && !quote.isFetching;
  const busy = place.isPending || razorpay.busy;
  const placeLabel = method === 'COD' ? 'Place order' : `Pay ${q ? formatINR(q.summary.totalPaise) : ''}`.trim();
  const onPlace = () => {
    if (!address) return setStep(1);
    if (!method) return setStep(2);
    place.mutate();
  };

  return (
    <div className="container-page pt-6 pb-28 sm:pt-8 lg:pb-12">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl">Checkout</h1>
        <p className="flex items-center gap-1.5 text-sm font-medium text-gray-600">
          <Lock className="size-4 text-success-500" aria-hidden /> Secure checkout
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-6">
        <ol className="space-y-4">
          {/* 1. Address */}
          <StepCard
            n={1}
            title="Delivery address"
            active={currentStep === 1}
            done={!!address && currentStep !== 1}
            summary={address && <AddressBlock address={address} />}
            onChange={() => setStep(1)}
          >
            {list.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-300 p-6 text-center">
                <MapPin className="mx-auto size-7 text-brand-600" aria-hidden />
                <p className="mt-2 font-semibold text-navy-900">Add a delivery address</p>
                <p className="mt-1 text-sm text-gray-600">Tell us where to deliver your order.</p>
                <Button className="mt-4" variant="secondary" onClick={() => setAddressDialog({ open: true, address: null })}>
                  <Plus className="size-4" aria-hidden /> Add address
                </Button>
              </div>
            ) : (
              <>
                <div role="radiogroup" aria-label="Delivery address" className="grid gap-3 md:grid-cols-2">
                  {list.map((a) => {
                    const selected = a.id === address?.id;
                    return (
                      <div
                        key={a.id}
                        className={cn(
                          'relative flex gap-3 rounded-xl border p-4 transition-colors',
                          selected ? 'border-brand-600 bg-brand-50/50 ring-1 ring-brand-600' : 'border-gray-200 hover:border-brand-300',
                        )}
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setChosenAddressId(a.id)}
                          className="absolute inset-0 rounded-xl focus-visible:ring-4 focus-visible:ring-brand-100 focus-visible:outline-none"
                          aria-label={`Deliver to ${a.name}, ${a.line1}, ${a.city} ${a.pincode}`}
                        />
                        <span
                          aria-hidden
                          className={cn('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2', selected ? 'border-brand-600 bg-brand-600' : 'border-gray-300')}
                        >
                          {selected && <span className="size-2 rounded-full bg-white" />}
                        </span>
                        <AddressBlock address={a} type isDefault={a.isDefault} />
                        <button
                          type="button"
                          onClick={() => setAddressDialog({ open: true, address: a })}
                          className="relative z-10 ml-auto h-fit rounded-lg p-1.5 text-gray-500 hover:bg-white hover:text-brand-700"
                          aria-label={`Edit address for ${a.name}`}
                        >
                          <Pencil className="size-4" aria-hidden />
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <Button variant="outline" onClick={() => setAddressDialog({ open: true, address: null })}>
                    <Plus className="size-4" aria-hidden /> Add new address
                  </Button>
                  <Button variant="secondary" disabled={!address} onClick={() => setStep(2)}>
                    Deliver here
                  </Button>
                </div>
              </>
            )}
          </StepCard>

          {/* 2. Payment */}
          <StepCard
            n={2}
            title="Payment method"
            active={currentStep === 2}
            done={currentStep === 3 && !!method}
            disabled={!address}
            summary={method && <p className="text-sm font-semibold text-navy-900">{method === 'COD' ? 'Cash on Delivery' : 'Pay online (UPI, cards, net banking, wallets)'}</p>}
            onChange={() => setStep(2)}
          >
            {!q ? (
              quote.isError ? (
                <ErrorState title="We couldn’t load payment options" description={friendlyError(quote.error)} onRetry={() => void quote.refetch()} />
              ) : (
                <div className="space-y-3">
                  <Skeleton className="h-20 w-full rounded-xl" />
                  <Skeleton className="h-20 w-full rounded-xl" />
                </div>
              )
            ) : (
              <>
                <div role="radiogroup" aria-label="Payment method" className="space-y-3">
                  <MethodOption
                    selected={method === 'RAZORPAY'}
                    disabled={!q.razorpayEnabled}
                    onSelect={() => setChosenMethod('RAZORPAY')}
                    icon={<CreditCard />}
                    title="Pay online"
                    description="UPI, credit & debit cards, net banking and wallets, secured by Razorpay"
                    reason={q.razorpayEnabled ? null : 'Online payments are temporarily unavailable. Please choose Cash on Delivery.'}
                  />
                  <MethodOption
                    selected={method === 'COD'}
                    disabled={!q.codAllowed}
                    onSelect={() => setChosenMethod('COD')}
                    icon={<Banknote />}
                    title="Cash on Delivery"
                    description={q.summary.codFeePaise > 0 && method === 'COD' ? `Pay when your order arrives · COD fee ${formatINR(q.summary.codFeePaise)}` : 'Pay in cash or UPI when your order arrives'}
                    reason={q.codAllowed ? null : (q.codUnavailableReason ?? 'Cash on Delivery isn’t available for this order.')}
                  />
                </div>
                {!q.razorpayEnabled && !q.codAllowed && (
                  <Alert tone="warning" className="mt-3">
                    No payment method is available for this order right now. Please try again later or contact support.
                  </Alert>
                )}
                <div className="mt-4 flex justify-end">
                  <Button variant="secondary" disabled={!method || methodInvalid} onClick={() => setStep(3)}>
                    Continue
                  </Button>
                </div>
              </>
            )}
          </StepCard>

          {/* 3. Review */}
          <StepCard n={3} title="Review your order" active={currentStep === 3} done={false} disabled={!address || !method}>
            <div className="space-y-4">
              {q?.warnings.length ? (
                <Alert tone="warning" title="Please note">
                  <ul className="list-disc space-y-0.5 pl-4">
                    {q.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </Alert>
              ) : null}
              {q && (
                <p className="flex items-center gap-2 rounded-xl bg-success-50 px-3 py-2.5 text-sm font-medium text-green-900">
                  <Truck className="size-4 shrink-0" aria-hidden /> {q.deliveryEstimate}
                </p>
              )}
              <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100">
                {items.map((l) => (
                  <li key={l.id} className="flex gap-3 p-3">
                    <div className="relative size-16 shrink-0 overflow-hidden rounded-lg border border-gray-100 bg-gray-50">
                      <SmartImage src={l.imageUrl} alt="" fill sizes="64px" className="object-contain p-1" />
                    </div>
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="line-clamp-2 font-medium text-navy-900">{l.title}</p>
                      <p className="mt-0.5 text-xs text-gray-500">
                        {[l.variantTitle, `Qty ${l.quantity}`, `Sold by ${l.sellerName}`].filter(Boolean).join(' · ')}
                      </p>
                      {(!l.inStock || l.availableQty < l.quantity) && <p className="mt-1 text-xs font-semibold text-danger-500">Not available in this quantity</p>}
                    </div>
                    <p className="shrink-0 text-sm font-semibold text-navy-900 tabular-nums">{formatINR(l.lineTotalPaise)}</p>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-gray-500">
                By placing your order you agree to RSHUB’s{' '}
                <a href="/terms" className="font-semibold text-brand-600 hover:underline">
                  Terms of Use
                </a>{' '}
                and{' '}
                <a href="/privacy" className="font-semibold text-brand-600 hover:underline">
                  Privacy Policy
                </a>
                .
              </p>
            </div>
          </StepCard>
        </ol>

        <aside className="space-y-4 lg:sticky lg:top-24" aria-label="Order summary">
          {problem && problem.kind !== 'OTHER' && <ProblemAlert problem={problem} onRemoveCoupon={() => removeCoupon.mutate()} removingCoupon={removeCoupon.isPending} />}
          {q?.coupon && !q.coupon.applied && problem?.kind !== 'COUPON_INVALID' && (
            <Alert
              tone="warning"
              title={`Coupon ${q.coupon.code} can’t be applied`}
              action={
                <Button size="sm" variant="outline" loading={removeCoupon.isPending} onClick={() => removeCoupon.mutate()}>
                  Remove coupon
                </Button>
              }
            >
              {q.coupon.message ?? 'Remove it to continue with your order.'}
            </Alert>
          )}
          <Card className="p-5">
            <h2 className="mb-2 text-xs font-bold tracking-wider text-gray-500 uppercase">Price details</h2>
            {q ? (
              <div className={cn('transition-opacity', quote.isFetching && 'opacity-60')}>
                <PriceSummaryRows summary={q.summary} coupon={q.coupon} />
              </div>
            ) : quote.isError ? (
              <ErrorState title="Couldn’t calculate your total" description={friendlyError(quote.error)} onRetry={() => void quote.refetch()} />
            ) : (
              <div className="space-y-2.5">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-5 w-full" />
                ))}
                <Skeleton className="mt-3 h-7 w-full" />
              </div>
            )}
            <Button size="lg" fullWidth className="mt-4 hidden lg:inline-flex" disabled={!ready || busy} loading={busy} onClick={onPlace}>
              <Lock className="size-4" aria-hidden />
              {placeLabel}
            </Button>
            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-gray-500">
              <ShieldCheck className="size-3.5 text-success-500" aria-hidden /> 100% secure payments · Easy returns
            </p>
          </Card>
          <p className="text-center text-xs text-gray-500">
            Need to change something?{' '}
            <Link href="/cart" className="font-semibold text-brand-600 hover:underline">
              Back to cart
            </Link>
          </p>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(10,22,51,0.08)] backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-display text-lg leading-tight font-extrabold text-navy-900 tabular-nums">{q ? formatINR(q.summary.totalPaise) : '—'}</p>
            <p className="text-xs text-gray-500">Inclusive of all taxes</p>
          </div>
          <Button size="lg" disabled={!ready || busy} loading={busy} onClick={onPlace} className="px-6">
            {placeLabel}
          </Button>
        </div>
      </div>

      <AddressFormDialog
        open={addressDialog.open}
        onOpenChange={(open) => setAddressDialog((s) => ({ ...s, open }))}
        address={addressDialog.address}
        defaults={{ name: user.name, phone: user.phone }}
        forceDefault={list.length === 0}
        onSaved={(a) => {
          setChosenAddressId(a.id);
          setStep(2);
        }}
      />
    </div>
  );
}

function StepCard({
  n,
  title,
  active,
  done,
  disabled,
  summary,
  onChange,
  children,
}: {
  n: number;
  title: string;
  active: boolean;
  done: boolean;
  disabled?: boolean;
  summary?: ReactNode;
  onChange?: () => void;
  children: ReactNode;
}) {
  return (
    <li>
      <Card className={cn('overflow-hidden transition-shadow', active && 'ring-1 ring-brand-100')}>
        <div className={cn('flex items-start gap-3 px-5 py-4', active && 'border-b border-gray-100 bg-gray-50/60')}>
          <span
            className={cn(
              'flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold',
              done ? 'bg-success-500 text-white' : active ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-500',
            )}
            aria-hidden
          >
            {done ? <Check className="size-4" /> : n}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className={cn('text-base font-bold', disabled && !active ? 'text-gray-400' : 'text-navy-900')}>
              <span className="sr-only">Step {n}: </span>
              {title}
            </h2>
            {!active && done && summary && <div className="mt-2">{summary}</div>}
          </div>
          {!active && done && onChange && (
            <Button size="sm" variant="outline" onClick={onChange} aria-label={`Change ${title.toLowerCase()}`}>
              Change
            </Button>
          )}
        </div>
        {active && <div className="animate-fade-in p-5">{children}</div>}
      </Card>
    </li>
  );
}

function MethodOption({
  selected,
  disabled,
  onSelect,
  icon,
  title,
  description,
  reason,
}: {
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
  icon: ReactNode;
  title: string;
  description: string;
  reason: string | null;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-disabled={disabled}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'flex w-full items-start gap-3 rounded-xl border p-4 text-left transition-colors focus-visible:ring-4 focus-visible:ring-brand-100 focus-visible:outline-none',
        selected ? 'border-brand-600 bg-brand-50/50 ring-1 ring-brand-600' : 'border-gray-200 hover:border-brand-300',
        disabled && 'cursor-not-allowed bg-gray-50 opacity-70 hover:border-gray-200',
      )}
    >
      <span aria-hidden className={cn('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2', selected ? 'border-brand-600 bg-brand-600' : 'border-gray-300')}>
        {selected && <span className="size-2 rounded-full bg-white" />}
      </span>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand-600 shadow-sm ring-1 ring-gray-100 [&_svg]:size-5" aria-hidden>
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block font-semibold text-navy-900">{title}</span>
        <span className="mt-0.5 block text-sm text-gray-600">{description}</span>
        {reason && <span className="mt-1 block text-xs font-medium text-amber-700">{reason}</span>}
      </span>
    </button>
  );
}

function ProblemAlert({ problem, onRemoveCoupon, removingCoupon }: { problem: PlaceOrderProblem; onRemoveCoupon: () => void; removingCoupon: boolean }) {
  switch (problem.kind) {
    case 'PRICE_CHANGED':
      return (
        <Alert tone="warning" title="Your total has changed">
          {problem.newTotalPaise !== null ? (
            <>
              The new total is <strong>{formatINR(problem.newTotalPaise)}</strong>. Review the updated price details and place your order again to confirm.
            </>
          ) : (
            problem.message
          )}
        </Alert>
      );
    case 'OUT_OF_STOCK':
      return (
        <Alert
          tone="danger"
          title="Some items are no longer available"
          action={
            <Button asChild size="sm" variant="outline">
              <Link href="/cart">Review cart</Link>
            </Button>
          }
        >
          {problem.items.length ? (
            <ul className="list-disc space-y-0.5 pl-4">
              {problem.items.map((i, idx) => (
                <li key={idx}>
                  {i.title}
                  {i.available !== null && i.requested !== null ? ` (${i.available === 0 ? 'out of stock' : `only ${i.available} of ${i.requested} available`})` : ''}
                </li>
              ))}
            </ul>
          ) : (
            problem.message
          )}
        </Alert>
      );
    case 'COUPON_INVALID':
      return (
        <Alert
          tone="danger"
          title="Coupon can’t be applied"
          action={
            <Button size="sm" variant="outline" loading={removingCoupon} onClick={onRemoveCoupon}>
              Remove coupon
            </Button>
          }
        >
          {problem.message}
        </Alert>
      );
    case 'CART_EMPTY':
      return (
        <Alert
          tone="danger"
          action={
            <Button asChild size="sm" variant="outline">
              <Link href="/">Continue shopping</Link>
            </Button>
          }
        >
          {problem.message}
        </Alert>
      );
    default:
      return <Alert tone="danger">{problem.message}</Alert>;
  }
}

function PageError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="container-page py-10">
      <ErrorState title="We couldn’t load checkout" description={message} onRetry={onRetry} />
    </div>
  );
}

export function CheckoutSkeleton() {
  return (
    <div className="container-page py-8" aria-busy="true" aria-label="Loading checkout">
      <Skeleton className="h-8 w-40" />
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <Skeleton className="h-48 w-full rounded-2xl" />
          <Skeleton className="h-16 w-full rounded-2xl" />
          <Skeleton className="h-16 w-full rounded-2xl" />
        </div>
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
    </div>
  );
}
