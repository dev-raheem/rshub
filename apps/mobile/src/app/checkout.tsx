import { type Address, type CheckoutQuote, formatINR, type PaymentMethod, type PlaceOrderResponse } from '@rshub/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatAddress } from '@/components/address-form';
import { AuthGate } from '@/components/auth-gate';
import { PriceSummaryCard } from '@/components/price-summary';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon, type IconName } from '@/components/ui/icon';
import { Card } from '@/components/ui/misc';
import { Screen } from '@/components/ui/screen';
import { ListSkeleton, Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState, InlineError } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useCart } from '@/hooks/use-cart';
import { api, ApiError, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { pendingPayments } from '@/lib/pending-payments';
import { qk } from '@/lib/query-keys';
import { colors, radii, spacing } from '@/lib/theme';
import { uuidv4 } from '@/lib/uuid';

export default function CheckoutScreen() {
  return (
    <AuthGate message="Sign in to place your order. Items in your cart are kept.">
      <Checkout />
    </AuthGate>
  );
}

function Checkout() {
  const qc = useQueryClient();
  const cart = useCart();
  const addresses = useQuery({ queryKey: qk.addresses, queryFn: () => api.get<Address[]>('/me/addresses') });
  const [addressId, setAddressId] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const idempotencyKey = useRef(uuidv4());

  // choose the default (or first) address once addresses load / after adding one
  const list = addresses.data ?? [];
  const selected = list.find((a) => a.id === addressId) ?? list.find((a) => a.isDefault) ?? list[0];

  // capabilities (which payment methods are allowed) for the selected address
  const caps = useQuery({
    queryKey: qk.quote({ addressId: selected?.id }),
    queryFn: () => api.post<CheckoutQuote>('/checkout/quote', { addressId: selected?.id }),
    enabled: !!selected,
  });
  // default payment method: Razorpay when enabled, else COD when allowed
  const defaultMethod: PaymentMethod | null = caps.data?.razorpayEnabled ? 'RAZORPAY' : caps.data?.codAllowed ? 'COD' : null;
  const effectiveMethod = method ?? defaultMethod;
  // the authoritative quote for the chosen method (includes COD fee etc.)
  const quote = useQuery({
    queryKey: qk.quote({ addressId: selected?.id, method: effectiveMethod }),
    queryFn: () => api.post<CheckoutQuote>('/checkout/quote', { addressId: selected?.id, paymentMethod: effectiveMethod }),
    enabled: !!selected && !!effectiveMethod,
    placeholderData: (p) => p,
  });

  const place = async () => {
    const method = effectiveMethod;
    if (!selected || !method || !quote.data) return;
    setError(null);
    setPlacing(true);
    try {
      const res = await api.post<PlaceOrderResponse>(
        '/orders',
        { addressId: selected.id, paymentMethod: method, expectedTotalPaise: quote.data.summary.totalPaise },
        { headers: { 'Idempotency-Key': idempotencyKey.current }, timeoutMs: 45_000 },
      );
      idempotencyKey.current = uuidv4();
      void qc.invalidateQueries({ queryKey: qk.cart });
      void qc.invalidateQueries({ queryKey: ['orders'] });
      haptic.success();
      if (res.payment) {
        pendingPayments.set(res.order.id, res.payment);
        router.replace(`/pay/${res.order.id}`);
      } else {
        router.replace(`/orders/${res.order.id}/success`);
      }
    } catch (e) {
      haptic.error();
      // Only a 4xx is a definitive rejection (no order exists). On a network error or 5xx the order may
      // have been created, so keep the key: a retry then replays the same order instead of creating a second.
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) idempotencyKey.current = uuidv4();
      if (e instanceof ApiError && e.code === 'PRICE_CHANGED') {
        await quote.refetch();
        setError('Prices in your cart changed since you last looked. Please review the new total and place the order again.');
      } else if (e instanceof ApiError && e.code === 'OUT_OF_STOCK') {
        void qc.invalidateQueries({ queryKey: qk.cart });
        const lines = (e.details as { lines?: { title: string; availableQty: number }[] } | undefined)?.lines ?? [];
        const detail = lines.map((l) => `${l.title} (${l.availableQty ? `only ${l.availableQty} left` : 'out of stock'})`).join(', ');
        setError(`${detail ? `${detail}. ` : `${e.message} `}Go back to your cart to update it.`);
      } else if (e instanceof ApiError && e.code === 'CART_CHANGED') {
        void qc.invalidateQueries({ queryKey: qk.cart });
        void qc.invalidateQueries({ queryKey: ['orders'] });
        setError('Your cart changed while placing the order — it may already have been placed. Check My Orders before trying again, or review your cart.');
      } else if (e instanceof ApiError && e.code === 'COD_UNAVAILABLE') {
        setMethod(quote.data.razorpayEnabled ? 'RAZORPAY' : null);
        setError(e.message || 'Cash on Delivery is not available for this order. Please pay online.');
      } else if (e instanceof ApiError && (e.isNetwork || e.status >= 500)) {
        setError('We could not confirm your order (connection problem). Tap the button again to retry — the same order is reused, so you will not be charged twice.');
      } else {
        setError(errorMessage(e));
      }
    } finally {
      setPlacing(false);
    }
  };

  if (cart.isLoading || addresses.isLoading) return <ListSkeleton rows={4} />;
  if (addresses.isError) return <ErrorState error={addresses.error} onRetry={() => void addresses.refetch()} />;
  if (cart.data && cart.data.items.filter((i) => i.inStock).length === 0) {
    return <EmptyState icon="cart" title="Your cart is empty" message="Add items to your cart to check out." actionLabel="Continue shopping" onAction={() => router.replace('/')} />;
  }

  const q = quote.data ?? caps.data;
  // expectedTotalPaise must come from a quote for exactly this address + method (not a placeholder from the previous one)
  const canPlace = !!selected && !!effectiveMethod && !!quote.data && !quote.isPlaceholderData && !placing && !quote.isFetching;

  return (
    <Screen
      scroll
      onRefresh={() => {
        void addresses.refetch();
        void quote.refetch();
      }}
      refreshing={quote.isRefetching}
      footer={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            {q ? <Text variant="h2">{formatINR(q.summary.totalPaise)}</Text> : <Skeleton width={90} height={22} />}
            <Text variant="tiny" color={colors.textMuted}>
              {effectiveMethod === 'COD' ? 'Pay on delivery' : 'Total payable'}
            </Text>
          </View>
          <Button
            title={effectiveMethod === 'RAZORPAY' ? 'Proceed to pay' : 'Place order'}
            variant="accent"
            size="lg"
            loading={placing}
            disabled={!canPlace}
            onPress={place}
            style={{ minWidth: 180 }}
            hapticFeedback={false}
          />
        </View>
      }>
      <InlineError message={error} />
      {error && error.includes('cart') ? <Button title="Go to cart" variant="outline" onPress={() => router.replace('/cart')} style={{ marginBottom: spacing.md }} /> : null}

      <Step n={1} title="Delivery address" />
      {list.length === 0 ? (
        <Card>
          <Text variant="body" color={colors.textMuted} style={{ marginBottom: spacing.md }}>
            Add an address to see delivery options and the final price.
          </Text>
          <Button title="Add delivery address" icon="plus" onPress={() => router.push('/account/addresses/edit?from=checkout')} />
        </Card>
      ) : (
        <View style={{ gap: spacing.sm }}>
          {list.map((a) => {
            const on = a.id === selected?.id;
            return (
              <Pressable
                key={a.id}
                onPress={() => {
                  haptic.select();
                  setAddressId(a.id);
                }}
                style={[styles.option, on && styles.optionOn]}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${a.name}, ${formatAddress(a)}`}>
                <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
                    <Text variant="bodyStrong">{a.name}</Text>
                    <Badge label={a.type} tone="neutral" />
                  </View>
                  <Text variant="small" color={colors.gray[700]}>
                    {formatAddress(a)}
                  </Text>
                  <Text variant="small" color={colors.textMuted}>
                    {a.phone}
                  </Text>
                </View>
              </Pressable>
            );
          })}
          <Button title="Add a new address" variant="ghost" icon="plus" onPress={() => router.push('/account/addresses/edit?from=checkout')} />
        </View>
      )}

      {selected ? (
        <>
          <Step n={2} title="Payment method" />
          {(caps.isError || quote.isError) && !q ? (
            <ErrorState compact error={caps.error ?? quote.error} onRetry={() => void caps.refetch().then(() => quote.refetch())} />
          ) : !q ? (
            <Skeleton height={120} radius={radii.md} />
          ) : (
            <View style={{ gap: spacing.sm }}>
              <PayOption
                icon="card"
                title="Pay online"
                subtitle={q.razorpayEnabled ? 'UPI, cards, netbanking & wallets via Razorpay' : 'Online payments are unavailable right now'}
                selected={effectiveMethod === 'RAZORPAY'}
                disabled={!q.razorpayEnabled}
                onPress={() => setMethod('RAZORPAY')}
              />
              <PayOption
                icon="cash"
                title="Cash on Delivery"
                subtitle={q.codAllowed ? (q.summary.codFeePaise && effectiveMethod === 'COD' ? `COD fee ${formatINR(q.summary.codFeePaise)} applies` : 'Pay with cash or UPI at your doorstep') : (q.codUnavailableReason ?? 'Not available for this order')}
                selected={effectiveMethod === 'COD'}
                disabled={!q.codAllowed}
                onPress={() => setMethod('COD')}
              />
              {!q.razorpayEnabled && !q.codAllowed ? (
                <InlineError message="No payment method is available for this order right now. Please try again later or contact support." />
              ) : null}
            </View>
          )}

          {q ? (
            <>
              <Step n={3} title="Review" />
              <Card style={{ marginBottom: spacing.md }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <Icon name="truck" size={18} color={colors.primary} />
                  <Text variant="bodyStrong">{q.deliveryEstimate}</Text>
                </View>
                {(cart.data?.items ?? [])
                  .filter((i) => i.inStock)
                  .map((i) => (
                    <View key={i.id} style={styles.line}>
                      <Text variant="small" style={{ flex: 1 }} numberOfLines={1}>
                        {i.quantity} × {i.title}
                      </Text>
                      <Text variant="smallStrong">{formatINR(i.lineTotalPaise)}</Text>
                    </View>
                  ))}
              </Card>
              {q.warnings.map((w) => (
                <View key={w} style={styles.warning}>
                  <Icon name="alert" size={14} color="#B7791F" />
                  <Text variant="small" style={{ flex: 1 }}>
                    {w}
                  </Text>
                </View>
              ))}
              <PriceSummaryCard summary={q.summary} couponCode={q.coupon?.applied ? q.coupon.code : null} title="Order summary" />
              <Text variant="tiny" color={colors.textMuted} center style={{ marginTop: spacing.md }}>
                By placing this order you agree to RSHUB&apos;s Terms of Use and Return Policy.
              </Text>
            </>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

function Step({ n, title }: { n: number; title: string }) {
  return (
    <View style={styles.step}>
      <View style={styles.stepN}>
        <Text variant="smallStrong" color={colors.white}>
          {n}
        </Text>
      </View>
      <Text variant="h3" accessibilityRole="header">
        {title}
      </Text>
    </View>
  );
}

function PayOption({
  icon,
  title,
  subtitle,
  selected,
  disabled,
  onPress,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={() => {
        haptic.select();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled: !!disabled }}
      style={[styles.option, selected && styles.optionOn, disabled && { opacity: 0.55 }]}>
      <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
      <Icon name={icon} size={22} color={colors.primary} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="small" color={colors.textMuted}>
          {subtitle}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg, marginBottom: spacing.md },
  stepN: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  optionOn: { borderColor: colors.primary, backgroundColor: '#F7F9FF' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.gray[400], alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  line: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
  warning: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', backgroundColor: colors.warningLight, padding: spacing.sm, borderRadius: radii.sm, marginBottom: spacing.sm },
});
