import { type CartLine, formatINR } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PriceSummaryCard } from '@/components/price-summary';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Card } from '@/components/ui/misc';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { ListSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useCart, useCartActions } from '@/hooks/use-cart';
import { api, errorMessage } from '@/lib/api';
import { mediaUrl } from '@/lib/config';
import { colors, fonts, radii, spacing } from '@/lib/theme';
import { useAuth } from '@/providers/auth';

interface AvailableCoupon {
  code: string;
  description: string | null;
}

export default function CartScreen() {
  const { isAuthenticated } = useAuth();
  const cart = useCart();
  const data = cart.data;
  const actions = useCartActions();
  const [lineError, setLineError] = useState<string | null>(null);

  const checkout = () => {
    if (!isAuthenticated) router.push('/login?reason=checkout&redirect=%2Fcheckout');
    else router.push('/checkout');
  };

  const purchasable = (data?.items ?? []).filter((l) => l.inStock);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.white }}>
      <View style={styles.header}>
        <Text variant="h1" accessibilityRole="header">
          My cart
        </Text>
        {data?.items.length ? (
          <Text variant="small" color={colors.textMuted}>
            {data.summary.itemCount} item{data.summary.itemCount === 1 ? '' : 's'}
          </Text>
        ) : null}
      </View>
      <FlatList
        style={{ backgroundColor: colors.bg }}
        data={data?.items ?? []}
        keyExtractor={(l) => l.id}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl }}
        refreshControl={<RefreshControl refreshing={cart.isRefetching} onRefresh={() => void cart.refetch()} tintColor={colors.primary} />}
        ListHeaderComponent={
          data ? (
            <View style={{ gap: spacing.md }}>
              {data.warnings.map((w) => (
                <View key={w} style={styles.warning} accessibilityRole="alert">
                  <Icon name="alert" size={16} color="#B7791F" />
                  <Text variant="small" style={{ flex: 1 }}>
                    {w}
                  </Text>
                </View>
              ))}
              {lineError ? (
                <Text variant="small" color={colors.danger}>
                  {lineError}
                </Text>
              ) : null}
              {data.items.length && data.summary.amountToFreeShippingPaise > 0 ? (
                <View style={styles.freeShip}>
                  <Icon name="truck" size={16} color={colors.primary} />
                  <Text variant="small" style={{ flex: 1 }}>
                    Add {formatINR(data.summary.amountToFreeShippingPaise)} more for FREE delivery
                  </Text>
                </View>
              ) : null}
            </View>
          ) : undefined
        }
        renderItem={({ item }) => (
          <CartItem
            line={item}
            busy={(actions.update.isPending && actions.update.variables?.lineId === item.id) || (actions.remove.isPending && actions.remove.variables?.lineId === item.id)}
            onQty={(quantity) =>
              actions.update.mutate({ lineId: item.id, variantId: item.variantId, quantity }, { onError: (e) => setLineError(errorMessage(e)), onSuccess: () => setLineError(null) })
            }
            onRemove={() => actions.remove.mutate({ lineId: item.id, variantId: item.variantId }, { onError: (e) => setLineError(errorMessage(e)) })}
          />
        )}
        ListEmptyComponent={
          cart.isLoading ? (
            <ListSkeleton rows={3} />
          ) : cart.isError ? (
            <ErrorState error={cart.error} onRetry={() => void cart.refetch()} />
          ) : (
            <EmptyState
              icon="cart"
              title="Your cart is empty"
              message="Explore top deals and add items you love."
              actionLabel="Start shopping"
              onAction={() => router.push('/')}
            />
          )
        }
        ListFooterComponent={
          data && data.items.length ? (
            <View style={{ gap: spacing.md, marginTop: spacing.sm }}>
              <CouponBox />
              <PriceSummaryCard summary={data.summary} couponCode={data.coupon?.applied ? data.coupon.code : null} />
              <View style={styles.trust}>
                <Icon name="shield" size={16} color={colors.gray[500]} />
                <Text variant="small" color={colors.textMuted} style={{ flex: 1 }}>
                  Safe and secure payments. Easy returns. 100% authentic products.
                </Text>
              </View>
            </View>
          ) : undefined
        }
      />
      {data && purchasable.length ? (
        <View style={styles.bottom}>
          <View style={{ flex: 1 }}>
            <Text variant="h2">{formatINR(data.summary.totalPaise)}</Text>
            <Text variant="tiny" color={colors.textMuted}>
              Total payable
            </Text>
          </View>
          <Button title={isAuthenticated ? 'Checkout' : 'Sign in to checkout'} variant="accent" size="lg" onPress={checkout} style={{ minWidth: 180 }} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function CartItem({ line, busy, onQty, onRemove }: { line: CartLine; busy: boolean; onQty: (q: number) => void; onRemove: () => void }) {
  return (
    <Card padded={false} style={{ padding: spacing.md }}>
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Pressable onPress={() => router.push(`/p/${line.slug}`)} accessibilityRole="link" accessibilityLabel={line.title}>
          <Image source={mediaUrl(line.imageUrl)} style={styles.img} contentFit="cover" />
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyMedium" numberOfLines={2}>
            {line.title}
          </Text>
          {line.variantTitle ? (
            <Text variant="small" color={colors.textMuted}>
              {line.variantTitle}
            </Text>
          ) : null}
          <Text variant="small" color={colors.textMuted}>
            Seller: {line.sellerName}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, marginTop: 2 }}>
            <Text variant="price">{formatINR(line.lineTotalPaise)}</Text>
            {line.unitMrpPaise > line.unitPricePaise ? (
              <Text variant="small" color={colors.textSubtle} style={{ textDecorationLine: 'line-through' }}>
                {formatINR(line.unitMrpPaise * line.quantity)}
              </Text>
            ) : null}
          </View>
          {!line.inStock ? (
            <Text variant="smallStrong" color={colors.danger}>
              Out of stock — remove to continue
            </Text>
          ) : line.availableQty < line.quantity ? (
            <Text variant="smallStrong" color={colors.danger}>
              Only {line.availableQty} available
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.itemActions}>
        {line.inStock ? (
          <QuantityStepper value={line.quantity} max={Math.max(1, Math.min(10, line.availableQty))} onChange={onQty} busy={busy} label={`Quantity for ${line.title}`} />
        ) : (
          <View />
        )}
        <Pressable onPress={onRemove} style={styles.remove} accessibilityRole="button" accessibilityLabel={`Remove ${line.title} from cart`}>
          <Icon name="trash" size={16} color={colors.gray[600]} />
          <Text variant="smallStrong" color={colors.gray[600]}>
            Remove
          </Text>
        </Pressable>
      </View>
    </Card>
  );
}

function CouponBox() {
  const cart = useCart();
  const { applyCoupon, removeCoupon } = useCartActions();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const coupons = useQuery({
    queryKey: ['coupons', 'available'],
    queryFn: () => api.get<AvailableCoupon[]>('/coupons/available'),
    staleTime: 5 * 60_000,
  });
  const applied = cart.data?.coupon;

  const apply = (c: string) => {
    if (c.trim().length < 3) {
      setError('Enter a valid coupon code');
      return;
    }
    setError(null);
    applyCoupon.mutate(c, {
      onSuccess: () => setCode(''),
      onError: (e) => setError(errorMessage(e)),
    });
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md }}>
        <Icon name="tag" size={18} color={colors.accent} />
        <Text variant="h3">Coupons & offers</Text>
      </View>
      {applied ? (
        <View style={[styles.applied, !applied.applied && { backgroundColor: colors.warningLight }]}>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{applied.code}</Text>
            <Text variant="small" color={applied.applied ? colors.success : '#B7791F'}>
              {applied.applied ? `You saved ${formatINR(applied.discountPaise)}` : (applied.message ?? 'Not applicable to this cart')}
            </Text>
          </View>
          <Button title="Remove" size="sm" variant="ghost" loading={removeCoupon.isPending} onPress={() => removeCoupon.mutate()} />
        </View>
      ) : (
        <>
          <View style={styles.couponRow}>
            <TextInput
              value={code}
              onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              placeholder="Enter coupon code"
              placeholderTextColor={colors.textSubtle}
              autoCapitalize="characters"
              style={styles.couponInput}
              accessibilityLabel="Coupon code"
              maxLength={32}
              onSubmitEditing={() => apply(code)}
            />
            <Button title="Apply" size="sm" loading={applyCoupon.isPending} onPress={() => apply(code)} />
          </View>
          {error ? (
            <Text variant="small" color={colors.danger} style={{ marginTop: spacing.xs }}>
              {error}
            </Text>
          ) : null}
          {(coupons.data ?? []).slice(0, 4).map((c) => (
            <Pressable key={c.code} onPress={() => apply(c.code)} style={styles.offer} accessibilityRole="button" accessibilityLabel={`Apply coupon ${c.code}`}>
              <View style={styles.codeTag}>
                <Text variant="smallStrong" color={colors.accentDark}>
                  {c.code}
                </Text>
              </View>
              <Text variant="small" color={colors.gray[700]} style={{ flex: 1 }} numberOfLines={2}>
                {c.description ?? 'Tap to apply'}
              </Text>
            </Pressable>
          ))}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  img: { width: 84, height: 84, borderRadius: radii.sm, backgroundColor: colors.gray[100] },
  itemActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.md },
  remove: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: spacing.sm },
  warning: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', backgroundColor: colors.warningLight, padding: spacing.md, borderRadius: radii.md },
  freeShip: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', backgroundColor: colors.primaryLight, padding: spacing.md, borderRadius: radii.md },
  couponRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  couponInput: {
    flex: 1,
    height: 40,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
    letterSpacing: 1,
  },
  applied: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.successLight, borderRadius: radii.md, padding: spacing.md },
  offer: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingTop: spacing.md },
  codeTag: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.accent, backgroundColor: colors.accentLight, borderRadius: radii.xs, paddingHorizontal: spacing.sm, paddingVertical: 3 },
  trust: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', paddingHorizontal: spacing.xs },
  bottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
