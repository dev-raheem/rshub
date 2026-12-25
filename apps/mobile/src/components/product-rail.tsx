import type { ProductCard as ProductCardData } from '@rshub/shared';
import { FlatList, View } from 'react-native';

import { useToggleWishlist, useWishlistIds } from '@/hooks/use-wishlist';
import { spacing } from '@/lib/theme';

import { PRODUCT_CARD_HEIGHT, ProductCard } from './product-card';
import { ProductCardSkeleton } from './ui/skeleton';

const CARD_W = 158;

export function ProductRail({ products, loading }: { products: ProductCardData[] | undefined; loading?: boolean }) {
  const saved = useWishlistIds();
  const toggle = useToggleWishlist();
  if (loading && !products?.length) {
    return (
      <View style={{ flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.lg }}>
        {[0, 1, 2].map((i) => (
          <ProductCardSkeleton key={i} width={CARD_W} />
        ))}
      </View>
    );
  }
  return (
    <FlatList
      horizontal
      data={products ?? []}
      keyExtractor={(p) => p.id}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: spacing.xs }}
      style={{ height: PRODUCT_CARD_HEIGHT + spacing.md }}
      getItemLayout={(_, index) => ({ length: CARD_W + spacing.md, offset: (CARD_W + spacing.md) * index, index })}
      initialNumToRender={4}
      windowSize={5}
      renderItem={({ item }) => (
        <ProductCard product={item} width={CARD_W} saved={saved.has(item.id)} onToggleWishlist={toggle} />
      )}
    />
  );
}
