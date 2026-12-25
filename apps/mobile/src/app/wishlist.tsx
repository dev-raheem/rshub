import type { CartView, Paginated, ProductCard as ProductCardData } from '@rshub/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, useWindowDimensions, View } from 'react-native';

import { AuthGate } from '@/components/auth-gate';
import { ProductCard } from '@/components/product-card';
import { Button } from '@/components/ui/button';
import { ListSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState, InlineError } from '@/components/ui/state-views';
import { useToggleWishlist } from '@/hooks/use-wishlist';
import { api, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { qk } from '@/lib/query-keys';
import { colors, spacing } from '@/lib/theme';

export default function WishlistScreen() {
  return (
    <AuthGate message="Sign in to see products you saved.">
      <Wishlist />
    </AuthGate>
  );
}

function Wishlist() {
  const { width } = useWindowDimensions();
  const colW = (width - spacing.lg * 2 - spacing.md) / 2;
  const qc = useQueryClient();
  const toggle = useToggleWishlist();
  const [error, setError] = useState<string | null>(null);
  const q = useInfiniteQuery({
    queryKey: qk.wishlist,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api.get<Paginated<ProductCardData>>('/wishlist', { page: pageParam, pageSize: 20 }),
    getNextPageParam: (l) => (l.page < l.totalPages ? l.page + 1 : undefined),
  });
  const move = useMutation({
    mutationFn: (productId: string) => api.post<CartView>(`/wishlist/${productId}/move-to-cart`),
    onSuccess: (cart) => {
      haptic.success();
      qc.setQueryData(qk.cart, cart);
      void qc.invalidateQueries({ queryKey: qk.cartCount });
      void qc.invalidateQueries({ queryKey: qk.wishlist });
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      data={items}
      keyExtractor={(p) => p.id}
      numColumns={2}
      columnWrapperStyle={{ gap: spacing.md, paddingHorizontal: spacing.lg }}
      contentContainerStyle={{ gap: spacing.lg, paddingVertical: spacing.lg }}
      ListHeaderComponent={error ? <View style={{ paddingHorizontal: spacing.lg }}><InlineError message={error} /></View> : undefined}
      refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => void q.refetch()} tintColor={colors.primary} />}
      onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && void q.fetchNextPage()}
      renderItem={({ item }) => (
        <View style={{ width: colW, gap: spacing.sm }}>
          <ProductCard product={item} saved onToggleWishlist={toggle} />
          <Button
            title={item.inStock ? 'Move to cart' : 'Out of stock'}
            size="sm"
            variant="secondary"
            icon="cart"
            disabled={!item.inStock}
            loading={move.isPending && move.variables === item.id}
            onPress={() => {
              setError(null);
              move.mutate(item.id);
            }}
          />
        </View>
      )}
      ListEmptyComponent={
        q.isLoading ? (
          <ListSkeleton />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          <EmptyState icon="heart" title="Your wishlist is empty" message="Tap the heart on any product to save it for later." actionLabel="Discover products" onAction={() => router.replace('/')} />
        )
      }
      ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={colors.primary} /> : undefined}
    />
  );
}
