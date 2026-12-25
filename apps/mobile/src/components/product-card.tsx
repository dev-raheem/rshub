import type { ProductCard as ProductCardData } from '@rshub/shared';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { mediaUrl } from '@/lib/config';
import { colors, radii, shadow, spacing } from '@/lib/theme';

import { Badge } from './ui/badge';
import { Icon } from './ui/icon';
import { Price } from './ui/price';
import { RatingPill } from './ui/rating-pill';
import { Text } from './ui/text';

export const PRODUCT_CARD_HEIGHT = 292;

export const ProductCard = memo(function ProductCard({
  product,
  width,
  saved,
  onToggleWishlist,
}: {
  product: ProductCardData;
  width?: number;
  saved?: boolean;
  onToggleWishlist?: (productId: string, saved: boolean) => void;
}) {
  const badge = product.badges?.[0];
  return (
    <Pressable
      onPress={() => router.push(`/p/${product.slug}`)}
      accessibilityRole="link"
      accessibilityLabel={`${product.title}${product.brand ? ` by ${product.brand.name}` : ''}`}
      style={({ pressed }) => [styles.card, width ? { width } : { flex: 1 }, pressed && { opacity: 0.92 }]}>
      <View style={styles.imageWrap}>
        <Image
          source={mediaUrl(product.imageUrl)}
          style={styles.image}
          contentFit="cover"
          transition={150}
          recyclingKey={product.id}
          accessibilityIgnoresInvertColors
        />
        {badge ? <Badge label={badge} tone="accent" style={styles.badge} /> : null}
        {!product.inStock ? (
          <View style={styles.oos}>
            <Text variant="smallStrong" color={colors.white}>
              Out of stock
            </Text>
          </View>
        ) : null}
        {onToggleWishlist ? (
          <Pressable
            onPress={() => onToggleWishlist(product.id, !!saved)}
            hitSlop={8}
            style={styles.heart}
            accessibilityRole="button"
            accessibilityState={{ selected: !!saved }}
            accessibilityLabel={saved ? 'Remove from wishlist' : 'Add to wishlist'}>
            <Icon name={saved ? 'heartFill' : 'heart'} size={18} color={saved ? colors.danger : colors.gray[500]} />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.body}>
        {product.brand ? (
          <Text variant="tiny" color={colors.textMuted} numberOfLines={1}>
            {product.brand.name.toUpperCase()}
          </Text>
        ) : null}
        <Text variant="small" numberOfLines={2} style={styles.title}>
          {product.title}
        </Text>
        <Price pricePaise={product.pricePaise} mrpPaise={product.mrpPaise} discountPercent={product.discountPercent} size="sm" />
        <View style={styles.meta}>
          <RatingPill rating={product.ratingAvg} count={product.ratingCount} />
          {product.freeDelivery ? (
            <Text variant="tiny" color={colors.success}>
              Free delivery
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.md,
    overflow: 'hidden',
    height: PRODUCT_CARD_HEIGHT,
    ...shadow.card,
  },
  imageWrap: { height: 160, backgroundColor: colors.gray[100] },
  image: { width: '100%', height: '100%' },
  badge: { position: 'absolute', top: spacing.sm, left: spacing.sm },
  heart: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  oos: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(10,22,51,0.7)',
    paddingVertical: 4,
    alignItems: 'center',
  },
  body: { padding: spacing.sm + 2, gap: 3, flex: 1 },
  title: { minHeight: 32 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 'auto' },
});
