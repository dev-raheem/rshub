import { formatINR, type ProductSort, type SearchResult } from '@rshub/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { type ReactElement, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useToggleWishlist, useWishlistIds } from '@/hooks/use-wishlist';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { colors, spacing } from '@/lib/theme';

import { PRODUCT_CARD_HEIGHT, ProductCard } from './product-card';
import { Button } from './ui/button';
import { Icon } from './ui/icon';
import { Chip, Sheet } from './ui/misc';
import { ProductCardSkeleton } from './ui/skeleton';
import { EmptyState, ErrorState } from './ui/state-views';
import { Text } from './ui/text';

export interface ListingFilters {
  brand: string[];
  minPrice?: number;
  maxPrice?: number;
  rating?: number;
  discount?: number;
  inStock?: boolean;
}

export const SORTS: { value: ProductSort; label: string }[] = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'popular', label: 'Popularity' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'newest', label: 'Newest first' },
  { value: 'rating', label: 'Customer rating' },
  { value: 'discount', label: 'Discount' },
];

const PRICE_BANDS: { label: string; min?: number; max?: number }[] = [
  { label: 'Under ₹500', max: 50_000 },
  { label: '₹500 – ₹1,000', min: 50_000, max: 100_000 },
  { label: '₹1,000 – ₹5,000', min: 100_000, max: 500_000 },
  { label: '₹5,000 – ₹20,000', min: 500_000, max: 2_000_000 },
  { label: 'Above ₹20,000', min: 2_000_000 },
];

const PAGE_SIZE = 20;

export function ProductListing({
  q,
  category,
  initialSort,
  initialBrand,
  header,
}: {
  q?: string;
  category?: string;
  initialSort?: ProductSort;
  initialBrand?: string;
  header?: ReactElement;
}) {
  const { width } = useWindowDimensions();
  const colW = (width - spacing.lg * 2 - spacing.md) / 2;
  const [sort, setSort] = useState<ProductSort>(initialSort ?? (q ? 'relevance' : 'popular'));
  const [filters, setFilters] = useState<ListingFilters>({ brand: initialBrand ? [initialBrand] : [] });
  const [sheet, setSheet] = useState<'sort' | 'filter' | null>(null);
  const saved = useWishlistIds();
  const toggle = useToggleWishlist();

  const params = useMemo(
    () => ({
      q: q || undefined,
      category: category || undefined,
      sort,
      brand: filters.brand,
      minPrice: filters.minPrice,
      maxPrice: filters.maxPrice,
      rating: filters.rating,
      discount: filters.discount,
      inStock: filters.inStock ? 'true' : undefined,
    }),
    [q, category, sort, filters],
  );

  const query = useInfiniteQuery({
    queryKey: qk.products(params),
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api.get<SearchResult>('/products', { ...params, page: pageParam, pageSize: PAGE_SIZE }),
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
  });

  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const first = query.data?.pages[0];
  const activeCount =
    filters.brand.length + (filters.minPrice || filters.maxPrice ? 1 : 0) + (filters.rating ? 1 : 0) + (filters.discount ? 1 : 0) + (filters.inStock ? 1 : 0);

  const toolbar = (
    <View>
      {header}
      <View style={styles.toolbar}>
        <Text variant="small" color={colors.textMuted} style={{ flex: 1 }}>
          {first ? `${first.total.toLocaleString('en-IN')} products` : ' '}
        </Text>
        <Pressable onPress={() => setSheet('sort')} style={styles.toolBtn} accessibilityRole="button" accessibilityLabel={`Sort, ${SORTS.find((s) => s.value === sort)?.label}`}>
          <Icon name="sort" size={16} color={colors.navy} />
          <Text variant="smallStrong">Sort</Text>
        </Pressable>
        <Pressable onPress={() => setSheet('filter')} style={styles.toolBtn} accessibilityRole="button" accessibilityLabel={`Filters${activeCount ? `, ${activeCount} applied` : ''}`}>
          <Icon name="filter" size={16} color={colors.navy} />
          <Text variant="smallStrong">Filter{activeCount ? ` (${activeCount})` : ''}</Text>
        </Pressable>
      </View>
      {first?.didYouMean && q ? (
        <Pressable
          onPress={() => router.setParams({ q: first.didYouMean ?? undefined })}
          accessibilityRole="link"
          accessibilityLabel={`Did you mean ${first.didYouMean}? Search for it`}
          style={{ paddingHorizontal: spacing.lg, marginBottom: spacing.sm }}>
          <Text variant="small" color={colors.textMuted}>
            Did you mean <Text variant="smallStrong" color={colors.primary}>{first.didYouMean}</Text>?
          </Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <>
      <FlatList
        data={items}
        keyExtractor={(p) => p.id}
        numColumns={2}
        columnWrapperStyle={{ gap: spacing.md, paddingHorizontal: spacing.lg }}
        contentContainerStyle={{ gap: spacing.md, paddingBottom: spacing.huge }}
        ListHeaderComponent={toolbar}
        renderItem={({ item }) => (
          <View style={{ width: colW }}>
            <ProductCard product={item} saved={saved.has(item.id)} onToggleWishlist={toggle} />
          </View>
        )}
        getItemLayout={(_, index) => {
          const row = Math.floor(index / 2);
          return { length: PRODUCT_CARD_HEIGHT + spacing.md, offset: (PRODUCT_CARD_HEIGHT + spacing.md) * row, index };
        }}
        onEndReachedThreshold={0.6}
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
        }}
        initialNumToRender={6}
        windowSize={9}
        removeClippedSubviews
        refreshControl={
          <RefreshControl refreshing={query.isRefetching && !query.isFetchingNextPage} onRefresh={() => void query.refetch()} tintColor={colors.primary} colors={[colors.primary]} />
        }
        ListEmptyComponent={
          query.isLoading ? (
            <View style={{ flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.lg }}>
              <ProductCardSkeleton />
              <ProductCardSkeleton />
            </View>
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={() => query.refetch()} />
          ) : (
            <EmptyState
              icon="search"
              title="No products found"
              message={activeCount ? 'Try removing some filters.' : 'Try a different search term or browse categories.'}
              actionLabel={activeCount ? 'Clear filters' : undefined}
              onAction={activeCount ? () => setFilters({ brand: [] }) : undefined}
            />
          )
        }
        ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={{ margin: spacing.lg }} /> : undefined}
      />

      <Sheet visible={sheet === 'sort'} onClose={() => setSheet(null)} title="Sort by">
        {SORTS.filter((s) => s.value !== 'relevance' || q).map((s) => (
          <Pressable
            key={s.value}
            onPress={() => {
              setSort(s.value);
              setSheet(null);
            }}
            style={styles.option}
            accessibilityRole="radio"
            accessibilityState={{ checked: sort === s.value }}>
            <Text variant={sort === s.value ? 'bodyStrong' : 'body'} color={sort === s.value ? colors.primary : colors.text}>
              {s.label}
            </Text>
            {sort === s.value ? <Icon name="check" size={18} color={colors.primary} /> : null}
          </Pressable>
        ))}
      </Sheet>

      <FilterSheet
        visible={sheet === 'filter'}
        onClose={() => setSheet(null)}
        facets={first?.facets}
        value={filters}
        onApply={(f) => {
          setFilters(f);
          setSheet(null);
        }}
      />
    </>
  );
}

function FilterSheet({
  visible,
  onClose,
  facets,
  value,
  onApply,
}: {
  visible: boolean;
  onClose: () => void;
  facets: SearchResult['facets'] | undefined;
  value: ListingFilters;
  onApply: (f: ListingFilters) => void;
}) {
  const [draft, setDraft] = useState<ListingFilters>(value);
  const [lastVisible, setLastVisible] = useState(visible);
  if (visible !== lastVisible) {
    setLastVisible(visible);
    if (visible) setDraft(value);
  }
  const brands = facets?.brands ?? [];
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Filters"
      footer={
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <Button title="Clear all" variant="outline" style={{ flex: 1 }} onPress={() => setDraft({ brand: [] })} />
          <Button title="Apply" style={{ flex: 1 }} onPress={() => onApply(draft)} />
        </View>
      }>
      <Text variant="h3" style={styles.groupTitle}>
        Price
      </Text>
      <View style={styles.chips}>
        {PRICE_BANDS.map((b) => {
          const on = draft.minPrice === b.min && draft.maxPrice === b.max;
          return (
            <Chip
              key={b.label}
              label={b.label}
              selected={on}
              onPress={() => setDraft((d) => (on ? { ...d, minPrice: undefined, maxPrice: undefined } : { ...d, minPrice: b.min, maxPrice: b.max }))}
            />
          );
        })}
      </View>
      {facets?.price && facets.price.maxPaise > 0 ? (
        <Text variant="small" color={colors.textMuted} style={{ marginTop: spacing.xs }}>
          Prices in results: {formatINR(facets.price.minPaise)} – {formatINR(facets.price.maxPaise)}
        </Text>
      ) : null}
      <Text variant="h3" style={styles.groupTitle}>
        Customer rating
      </Text>
      <View style={styles.chips}>
        {[4, 3].map((r) => (
          <Chip key={r} label={`${r}★ & above`} selected={draft.rating === r} onPress={() => setDraft((d) => ({ ...d, rating: d.rating === r ? undefined : r }))} />
        ))}
      </View>
      <Text variant="h3" style={styles.groupTitle}>
        Discount
      </Text>
      <View style={styles.chips}>
        {[10, 30, 50].map((p) => (
          <Chip key={p} label={`${p}% or more`} selected={draft.discount === p} onPress={() => setDraft((d) => ({ ...d, discount: d.discount === p ? undefined : p }))} />
        ))}
      </View>
      <Text variant="h3" style={styles.groupTitle}>
        Availability
      </Text>
      <View style={styles.chips}>
        <Chip label="In stock only" selected={!!draft.inStock} onPress={() => setDraft((d) => ({ ...d, inStock: !d.inStock }))} />
      </View>
      {brands.length ? (
        <>
          <Text variant="h3" style={styles.groupTitle}>
            Brand
          </Text>
          <View style={styles.chips}>
            {brands.map((b) => {
              const on = draft.brand.includes(b.slug);
              return (
                <Chip
                  key={b.slug}
                  label={`${b.name} (${b.count})`}
                  selected={on}
                  onPress={() => setDraft((d) => ({ ...d, brand: on ? d.brand.filter((x) => x !== b.slug) : [...d.brand, b.slug] }))}
                />
              );
            })}
          </View>
        </>
      ) : null}
      <View style={{ height: spacing.lg }} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  option: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.md + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  groupTitle: { marginTop: spacing.lg, marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
