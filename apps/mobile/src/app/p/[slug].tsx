import type { ProductCard, ProductDetail, ProductVariant } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DeliveryCheck } from '@/components/product/delivery-check';
import { ImageGallery } from '@/components/product/image-gallery';
import { ReviewsSection } from '@/components/product/reviews';
import { ProductRail } from '@/components/product-rail';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Card } from '@/components/ui/misc';
import { Price } from '@/components/ui/price';
import { RatingPill } from '@/components/ui/rating-pill';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, InlineError } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useCartActions } from '@/hooks/use-cart';
import { useToggleWishlist, useWishlistIds } from '@/hooks/use-wishlist';
import { api, errorMessage } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { colors, radii, spacing } from '@/lib/theme';
import { useAuth } from '@/providers/auth';

export default function ProductScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const q = useQuery({ queryKey: qk.product(slug), queryFn: () => api.get<ProductDetail>(`/products/${encodeURIComponent(slug)}`) });
  const related = useQuery({
    queryKey: qk.related(slug),
    queryFn: () => api.get<ProductCard[]>(`/products/${encodeURIComponent(slug)}/related`, { limit: 12 }),
    enabled: q.isSuccess,
  });

  if (q.isLoading) return <ProductSkeleton />;
  if (q.isError || !q.data) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.bg }}>
        <Stack.Screen options={{ title: 'Product' }} />
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      </View>
    );
  }
  return <ProductView product={q.data} related={related.data} refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />;
}

function pickVariant(p: ProductDetail, color: string | null, size: string | null): ProductVariant | undefined {
  return (
    p.variants.find((v) => (color === null || v.color === color) && (size === null || v.size === size)) ??
    p.variants.find((v) => v.id === p.defaultVariantId) ??
    p.variants[0]
  );
}

function ProductView({
  product: p,
  related,
  refreshing,
  onRefresh,
}: {
  product: ProductDetail;
  related?: ProductCard[];
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const { isAuthenticated } = useAuth();
  const initial = p.variants.find((v) => v.id === p.defaultVariantId) ?? p.variants[0];
  const [color, setColor] = useState<string | null>(initial?.color ?? null);
  const [size, setSize] = useState<string | null>(initial?.size ?? null);
  const [showAllDesc, setShowAllDesc] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const variant = pickVariant(p, color, size);
  const saved = useWishlistIds().has(p.id);
  const toggleWishlist = useToggleWishlist();
  const { add } = useCartActions();

  const images = useMemo(() => {
    const forVariant = p.images.filter((i) => i.variantId && i.variantId === variant?.id);
    return forVariant.length ? [...forVariant, ...p.images.filter((i) => i.variantId !== variant?.id)] : p.images;
  }, [p.images, variant?.id]);

  const colorOpt = p.options.find((o) => o.name === 'color');
  const sizeOpt = p.options.find((o) => o.name === 'size');
  const inStock = !!variant?.inStock;

  const addToCart = async (buyNow: boolean) => {
    if (!variant) return;
    setError(null);
    try {
      await add.mutateAsync({ variantId: variant.id, quantity: 1 });
      if (buyNow) {
        if (isAuthenticated) router.push('/checkout');
        else router.push('/cart');
      } else {
        setAdded(true);
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => (
            <Pressable onPress={() => router.push('/cart')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Go to cart">
              <Icon name="cart" size={22} color={colors.navy} />
            </Pressable>
          ),
        }}
      />
      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.xxxl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
        <ImageGallery images={images} title={p.title} />
        <View style={styles.block}>
          {p.brand ? (
            <Pressable onPress={() => router.push(`/search?brand=${encodeURIComponent(p.brand!.slug)}`)} accessibilityRole="link">
              <Text variant="smallStrong" color={colors.primary}>
                {p.brand.name}
              </Text>
            </Pressable>
          ) : null}
          <Text variant="h2" style={{ marginTop: 2 }} accessibilityRole="header">
            {p.title}
          </Text>
          <View style={styles.rowWrap}>
            <RatingPill rating={p.ratingAvg} count={p.ratingCount} size="md" />
            {p.badges.map((b) => (
              <Badge key={b} label={b} tone="accent" />
            ))}
          </View>
          <View style={{ marginTop: spacing.md }}>
            <Price pricePaise={variant?.pricePaise ?? p.pricePaise} mrpPaise={variant?.mrpPaise ?? p.mrpPaise} discountPercent={variant?.discountPercent ?? p.discountPercent} size="lg" />
            <Text variant="small" color={colors.textMuted}>
              Inclusive of all taxes
            </Text>
          </View>
          <View style={{ marginTop: spacing.sm }}>
            {!inStock ? (
              <Badge label="Out of stock" tone="danger" />
            ) : variant && variant.availableQty > 0 && variant.availableQty <= 5 ? (
              <Text variant="smallStrong" color={colors.danger}>
                Hurry, only {variant.availableQty} left!
              </Text>
            ) : (
              <Text variant="smallStrong" color={colors.success}>
                In stock
              </Text>
            )}
          </View>
        </View>

        {colorOpt && colorOpt.values.length > 0 ? (
          <View style={styles.block}>
            <Text variant="h3">
              Colour: <Text variant="body">{color}</Text>
            </Text>
            <View style={styles.options}>
              {colorOpt.values.map((v) => {
                const on = v.value === color;
                const exists = p.variants.some((x) => x.color === v.value && x.inStock);
                return (
                  <Pressable
                    key={v.value}
                    onPress={() => {
                      setColor(v.value);
                      if (size && !p.variants.some((x) => x.color === v.value && x.size === size)) {
                        setSize(p.variants.find((x) => x.color === v.value)?.size ?? null);
                      }
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={`${v.value}${exists ? '' : ', out of stock'}`}
                    style={[styles.opt, on && styles.optOn, !exists && { opacity: 0.5 }]}>
                    {v.hex ? <View style={[styles.swatch, { backgroundColor: v.hex }]} /> : null}
                    <Text variant="smallStrong" color={on ? colors.primary : colors.text}>
                      {v.value}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {sizeOpt && sizeOpt.values.length > 0 ? (
          <View style={styles.block}>
            <Text variant="h3">
              Size: <Text variant="body">{size}</Text>
            </Text>
            <View style={styles.options}>
              {sizeOpt.values.map((v) => {
                const on = v.value === size;
                const match = p.variants.find((x) => x.size === v.value && (color === null || x.color === color));
                return (
                  <Pressable
                    key={v.value}
                    onPress={() => setSize(v.value)}
                    disabled={!match}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on, disabled: !match }}
                    accessibilityLabel={`Size ${v.value}${match?.inStock ? '' : ', unavailable'}`}
                    style={[styles.opt, styles.sizeOpt, on && styles.optOn, !match?.inStock && { opacity: 0.45 }]}>
                    <Text variant="bodyStrong" color={on ? colors.primary : colors.text}>
                      {v.value}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <View style={styles.block}>
          <Text variant="h3" style={{ marginBottom: spacing.sm }}>
            Delivery
          </Text>
          <DeliveryCheck productId={p.id} fallbackEstimate={p.deliveryEstimate} productCod={p.isCodAvailable} />
          <View style={styles.perks}>
            <Perk icon="returns" text={p.isReturnable ? `${p.returnWindowDays}-day returns` : 'Not returnable'} />
            <Perk icon="cash" text={p.isCodAvailable ? 'COD available' : 'Prepaid only'} />
            <Perk icon="shield" text={p.warranty ?? 'Secure payments'} />
          </View>
        </View>

        {p.highlights.length ? (
          <View style={styles.block}>
            <Text variant="h3" style={{ marginBottom: spacing.sm }}>
              Highlights
            </Text>
            {p.highlights.map((h) => (
              <View key={h} style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: 6 }}>
                <Text variant="body" color={colors.primary}>
                  •
                </Text>
                <Text variant="body" style={{ flex: 1 }}>
                  {h}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.block}>
          <Text variant="h3" style={{ marginBottom: spacing.sm }}>
            Description
          </Text>
          <Text variant="body" color={colors.gray[700]} numberOfLines={showAllDesc ? undefined : 6}>
            {p.description}
          </Text>
          <Pressable onPress={() => setShowAllDesc((s) => !s)} style={{ marginTop: spacing.sm }} accessibilityRole="button">
            <Text variant="smallStrong" color={colors.primary}>
              {showAllDesc ? 'Show less' : 'Read more'}
            </Text>
          </Pressable>
        </View>

        {p.specifications.length ? (
          <View style={styles.block}>
            <Text variant="h3" style={{ marginBottom: spacing.sm }}>
              Specifications
            </Text>
            {p.specifications.map((g) => (
              <View key={g.group} style={{ marginBottom: spacing.md }}>
                <Text variant="smallStrong" color={colors.textMuted} style={{ marginBottom: 4 }}>
                  {g.group.toUpperCase()}
                </Text>
                {g.items.map((it) => (
                  <View key={it.label} style={styles.specRow}>
                    <Text variant="small" color={colors.textMuted} style={{ width: '40%' }}>
                      {it.label}
                    </Text>
                    <Text variant="small" style={{ flex: 1 }}>
                      {it.value}
                    </Text>
                  </View>
                ))}
              </View>
            ))}
            <View style={styles.specRow}>
              <Text variant="small" color={colors.textMuted} style={{ width: '40%' }}>
                Country of origin
              </Text>
              <Text variant="small" style={{ flex: 1 }}>
                {p.countryOfOrigin}
              </Text>
            </View>
            {p.manufacturerDetails ? (
              <View style={styles.specRow}>
                <Text variant="small" color={colors.textMuted} style={{ width: '40%' }}>
                  Manufacturer
                </Text>
                <Text variant="small" style={{ flex: 1 }}>
                  {p.manufacturerDetails}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={styles.block}>
          <Card style={styles.seller} padded={false}>
            <Icon name="store" size={22} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text variant="small" color={colors.textMuted}>
                Sold by
              </Text>
              <Text variant="bodyStrong">{p.seller.storeName}</Text>
            </View>
            {p.seller.ratingAvg ? <RatingPill rating={p.seller.ratingAvg} /> : null}
          </Card>
        </View>

        <View style={styles.block}>
          <ReviewsSection productId={p.id} />
        </View>

        {related?.length ? (
          <View style={{ marginTop: spacing.md }}>
            <Text variant="h2" style={{ paddingHorizontal: spacing.lg, marginBottom: spacing.md }}>
              You may also like
            </Text>
            <ProductRail products={related} />
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        {error ? <InlineError message={error} /> : null}
        {added ? (
          <Pressable onPress={() => router.push('/cart')} style={styles.addedBar} accessibilityRole="button" accessibilityLiveRegion="polite">
            <Icon name="checkCircle" size={18} color={colors.success} />
            <Text variant="bodyStrong" style={{ flex: 1 }}>
              Added to cart
            </Text>
            <Text variant="bodyStrong" color={colors.primary}>
              View cart
            </Text>
          </Pressable>
        ) : null}
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Pressable
            onPress={() => toggleWishlist(p.id, saved)}
            style={styles.wish}
            accessibilityRole="button"
            accessibilityState={{ selected: saved }}
            accessibilityLabel={saved ? 'Remove from wishlist' : 'Add to wishlist'}>
            <Icon name={saved ? 'heartFill' : 'heart'} size={22} color={saved ? colors.danger : colors.gray[600]} />
          </Pressable>
          <Button title="Add to cart" variant="secondary" icon="cart" style={{ flex: 1 }} disabled={!inStock} loading={add.isPending} onPress={() => addToCart(false)} hapticFeedback={false} />
          <Button title={inStock ? 'Buy now' : 'Out of stock'} variant="accent" style={{ flex: 1 }} disabled={!inStock} onPress={() => addToCart(true)} hapticFeedback={false} />
        </View>
      </View>
    </SafeAreaView>
  );
}

function Perk({ icon, text }: { icon: 'returns' | 'cash' | 'shield'; text: string }) {
  return (
    <View style={styles.perk}>
      <View style={styles.perkIcon}>
        <Icon name={icon} size={18} color={colors.primary} />
      </View>
      <Text variant="tiny" center numberOfLines={2}>
        {text}
      </Text>
    </View>
  );
}

function ProductSkeleton() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <Skeleton height={340} radius={0} />
      <View style={{ padding: spacing.lg, gap: spacing.md }}>
        <Skeleton height={14} width="30%" />
        <Skeleton height={20} />
        <Skeleton height={20} width="70%" />
        <Skeleton height={28} width="45%" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { backgroundColor: colors.white, padding: spacing.lg, marginTop: spacing.sm },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  opt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  sizeOpt: { minWidth: 52, justifyContent: 'center' },
  optOn: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  swatch: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: colors.gray[300] },
  perks: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.lg, gap: spacing.sm },
  perk: { flex: 1, alignItems: 'center', gap: spacing.xs },
  perkIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  specRow: { flexDirection: 'row', gap: spacing.md, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.gray[100] },
  seller: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, shadowOpacity: 0, elevation: 0, borderWidth: 1, borderColor: colors.border },
  footer: {
    backgroundColor: colors.white,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  wish: { width: 46, height: 46, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  addedBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.successLight, borderRadius: radii.md, padding: spacing.md, marginBottom: spacing.sm },
});
