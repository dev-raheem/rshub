import type { CategoryNode } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui/icon';
import { ListSkeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { api } from '@/lib/api';
import { mediaUrl } from '@/lib/config';
import { qk } from '@/lib/query-keys';
import { colors, radii, spacing } from '@/lib/theme';

export default function CategoriesScreen() {
  const q = useQuery({ queryKey: qk.categories, queryFn: () => api.get<CategoryNode[]>('/categories'), staleTime: 5 * 60_000 });
  const [selected, setSelected] = useState<string | null>(null);
  const roots = q.data ?? [];
  const active = roots.find((r) => r.id === selected) ?? roots[0];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.white }}>
      <View style={styles.header}>
        <Text variant="h1" accessibilityRole="header">
          Categories
        </Text>
      </View>
      {q.isLoading ? (
        <ListSkeleton rows={8} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <View style={styles.split}>
          <FlatList
            style={styles.rail}
            data={roots}
            keyExtractor={(c) => c.id}
            renderItem={({ item }) => {
              const on = item.id === active?.id;
              return (
                <Pressable
                  onPress={() => setSelected(item.id)}
                  style={[styles.railItem, on && styles.railItemOn]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={item.name}>
                  <View style={[styles.railImg, on && { borderColor: colors.primary }]}>
                    <Image source={mediaUrl(item.imageUrl)} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                  </View>
                  <Text variant="tiny" center numberOfLines={2} color={on ? colors.primary : colors.gray[700]}>
                    {item.name}
                  </Text>
                </Pressable>
              );
            }}
          />
          {active ? (
            <FlatList
              style={{ flex: 1, backgroundColor: colors.bg }}
              contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
              data={active.children}
              keyExtractor={(c) => c.id}
              refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.primary} />}
              ListHeaderComponent={
                <Pressable onPress={() => router.push(`/c/${active.slug}`)} style={styles.allRow} accessibilityRole="link" accessibilityLabel={`Shop all ${active.name}`}>
                  <View style={{ flex: 1 }}>
                    <Text variant="h3" color={colors.white}>
                      All {active.name}
                    </Text>
                    {typeof active.productCount === 'number' ? (
                      <Text variant="small" color={colors.gray[200]}>
                        {active.productCount} products
                      </Text>
                    ) : null}
                  </View>
                  <Icon name="chevronRight" size={18} color={colors.white} />
                </Pressable>
              }
              renderItem={({ item }) => <SubCategory node={item} />}
            />
          ) : null}
        </View>
      )}
    </SafeAreaView>
  );
}

function SubCategory({ node }: { node: CategoryNode }) {
  return (
    <View style={styles.sub}>
      <Pressable onPress={() => router.push(`/c/${node.slug}`)} style={styles.subHead} accessibilityRole="link" accessibilityLabel={node.name}>
        <Image source={mediaUrl(node.imageUrl)} style={styles.subImg} contentFit="cover" />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{node.name}</Text>
          {typeof node.productCount === 'number' ? (
            <Text variant="small" color={colors.textMuted}>
              {node.productCount} products
            </Text>
          ) : null}
        </View>
        <Icon name="chevronRight" size={16} color={colors.textSubtle} />
      </Pressable>
      {node.children.length ? (
        <View style={styles.leafWrap}>
          {node.children.map((c) => (
            <Pressable key={c.id} onPress={() => router.push(`/c/${c.slug}`)} style={styles.leaf} accessibilityRole="link">
              <Text variant="small">{c.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  split: { flex: 1, flexDirection: 'row' },
  rail: { width: 92, flexGrow: 0, backgroundColor: colors.white },
  railItem: { alignItems: 'center', paddingVertical: spacing.md, paddingHorizontal: spacing.xs, gap: spacing.xs, borderLeftWidth: 3, borderLeftColor: 'transparent' },
  railItemOn: { backgroundColor: colors.primaryLight, borderLeftColor: colors.primary },
  railImg: { width: 52, height: 52, borderRadius: 26, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent', backgroundColor: colors.gray[100] },
  allRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.primary, borderRadius: radii.md, padding: spacing.lg, marginBottom: spacing.xs },
  sub: { backgroundColor: colors.white, borderRadius: radii.md, padding: spacing.md },
  subHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  subImg: { width: 44, height: 44, borderRadius: radii.sm, backgroundColor: colors.gray[100] },
  leafWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  leaf: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radii.pill, backgroundColor: colors.gray[100] },
});
