import type { CategoryDetail } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { FlatList, Pressable, View } from 'react-native';

import { ProductListing } from '@/components/product-listing';
import { Text } from '@/components/ui/text';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { colors, radii, spacing } from '@/lib/theme';

export default function CategoryScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const cat = useQuery({ queryKey: qk.category(slug), queryFn: () => api.get<CategoryDetail>(`/categories/${encodeURIComponent(slug)}`) });
  const children = cat.data?.children ?? [];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: cat.data?.name ?? '' }} />
      <ProductListing
        key={slug}
        category={slug}
        header={
          children.length ? (
            <FlatList
              horizontal
              data={children}
              keyExtractor={(c) => c.id}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.sm }}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => router.push(`/c/${item.slug}`)}
                  accessibilityRole="link"
                  style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.pill, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border }}>
                  <Text variant="smallStrong">{item.name}</Text>
                </Pressable>
              )}
            />
          ) : undefined
        }
      />
    </View>
  );
}
