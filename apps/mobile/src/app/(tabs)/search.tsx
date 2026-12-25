import type React from 'react';
import { type ProductSort } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ProductListing, SORTS } from '@/components/product-listing';
import { Icon } from '@/components/ui/icon';
import { Chip } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { useDebounced } from '@/hooks/use-debounced';
import { api } from '@/lib/api';
import { mediaUrl } from '@/lib/config';
import { qk } from '@/lib/query-keys';
import { getJSON, KEYS, setJSON } from '@/lib/storage';
import { colors, fonts, radii, spacing } from '@/lib/theme';

interface Suggestions {
  products: { id: string; title: string; slug: string; imageUrl: string | null }[];
  categories: { name: string; slug: string }[];
  brands: { name: string; slug: string; logoUrl: string | null }[];
}

const POPULAR = ['smartphone', 'earbuds', 'kurta', 'running shoes', 'mixer grinder', 'smartwatch'];

export default function SearchScreen() {
  const params = useLocalSearchParams<{ q?: string; sort?: string; brand?: string; category?: string; focus?: string }>();
  const [text, setText] = useState(params.q ?? '');
  const [submitted, setSubmitted] = useState<string | null>(params.q ?? null);
  const [focused, setFocused] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const debounced = useDebounced(text.trim(), 220);

  const browse = !!(params.sort || params.brand || params.category);
  const initialSort = SORTS.some((s) => s.value === params.sort) ? (params.sort as ProductSort) : undefined;

  useEffect(() => {
    void getJSON<string[]>(KEYS.recentSearches, []).then(setRecent);
  }, []);

  // react to new navigation params (e.g. tapping a home "view all" while the tab is mounted)
  const paramsKey = `${params.q ?? ''}|${params.sort ?? ''}|${params.brand ?? ''}|${params.category ?? ''}|${params.focus ?? ''}`;
  const [lastKey, setLastKey] = useState(paramsKey);
  if (paramsKey !== lastKey) {
    setLastKey(paramsKey);
    setText(params.q ?? '');
    setSubmitted(params.q ?? null);
  }
  useEffect(() => {
    if (params.focus) setTimeout(() => input.current?.focus(), 250);
  }, [params.focus]);

  const suggest = useQuery({
    queryKey: qk.suggest(debounced),
    queryFn: () => api.get<Suggestions>('/products/suggest', { q: debounced }),
    enabled: focused && debounced.length >= 2,
    staleTime: 60_000,
  });

  const run = (q: string) => {
    const term = q.trim();
    if (!term) return;
    Keyboard.dismiss();
    setText(term);
    setSubmitted(term);
    setFocused(false);
    const next = [term, ...recent.filter((r) => r.toLowerCase() !== term.toLowerCase())].slice(0, 8);
    setRecent(next);
    void setJSON(KEYS.recentSearches, next);
  };

  const showSuggestions = focused || (!submitted && !browse);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.white }}>
      <View style={styles.bar}>
        <View style={styles.field}>
          <Icon name="search" size={18} color={colors.textMuted} />
          <TextInput
            ref={input}
            value={text}
            onChangeText={setText}
            onFocus={() => setFocused(true)}
            onSubmitEditing={() => run(text)}
            placeholder="Search products, brands, categories"
            placeholderTextColor={colors.textSubtle}
            returnKeyType="search"
            autoCorrect={false}
            style={styles.input}
            accessibilityLabel="Search"
            maxFontSizeMultiplier={1.5}
          />
          {text ? (
            <Pressable
              onPress={() => {
                setText('');
                input.current?.focus();
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear search">
              <Icon name="close" size={16} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
        {focused ? (
          <Pressable
            onPress={() => {
              Keyboard.dismiss();
              setFocused(false);
            }}
            accessibilityRole="button">
            <Text variant="bodyStrong" color={colors.primary}>
              Cancel
            </Text>
          </Pressable>
        ) : null}
      </View>

      {showSuggestions ? (
        <FlatList
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          data={debounced.length >= 2 ? (suggest.data?.products ?? []) : []}
          keyExtractor={(p) => p.id}
          ListHeaderComponent={
            debounced.length >= 2 ? (
              <View>
                <Pressable onPress={() => run(text)} style={styles.sugRow} accessibilityRole="button">
                  <Icon name="search" size={16} color={colors.primary} />
                  <Text variant="bodyStrong" color={colors.primary}>
                    Search for “{text.trim()}”
                  </Text>
                </Pressable>
                {(suggest.data?.categories ?? []).map((c) => (
                  <Pressable key={c.slug} onPress={() => router.push(`/c/${c.slug}`)} style={styles.sugRow} accessibilityRole="link">
                    <Icon name="grid" size={16} color={colors.textMuted} />
                    <Text variant="body">
                      in <Text variant="bodyStrong">{c.name}</Text>
                    </Text>
                  </Pressable>
                ))}
                {(suggest.data?.brands ?? []).map((b) => (
                  <Pressable key={b.slug} onPress={() => router.push(`/search?brand=${encodeURIComponent(b.slug)}`)} style={styles.sugRow} accessibilityRole="link">
                    <Icon name="tag" size={16} color={colors.textMuted} />
                    <Text variant="body">
                      Brand: <Text variant="bodyStrong">{b.name}</Text>
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <View style={{ padding: spacing.lg, gap: spacing.xl }}>
                {recent.length ? (
                  <View>
                    <View style={styles.rowBetween}>
                      <Text variant="h3">Recent searches</Text>
                      <Pressable
                        onPress={() => {
                          setRecent([]);
                          void setJSON(KEYS.recentSearches, []);
                        }}
                        accessibilityRole="button">
                        <Text variant="smallStrong" color={colors.primary}>
                          Clear
                        </Text>
                      </Pressable>
                    </View>
                    <View style={styles.chips}>
                      {recent.map((r) => (
                        <Chip key={r} label={r} icon="clock" onPress={() => run(r)} />
                      ))}
                    </View>
                  </View>
                ) : null}
                <View>
                  <Text variant="h3">Popular searches</Text>
                  <View style={styles.chips}>
                    {POPULAR.map((r) => (
                      <Chip key={r} label={r} onPress={() => run(r)} />
                    ))}
                  </View>
                </View>
                <Pressable onPress={() => router.push('/assistant')} style={styles.ai} accessibilityRole="button">
                  <Icon name="sparkles" size={20} color={colors.primary} />
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong">Ask the AI shopping assistant</Text>
                    <Text variant="small" color={colors.textMuted}>
                      Describe what you need in your own words
                    </Text>
                  </View>
                  <Icon name="chevronRight" size={16} color={colors.textSubtle} />
                </Pressable>
              </View>
            )
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => router.push(`/p/${item.slug}`)} style={styles.sugRow} accessibilityRole="link" accessibilityLabel={item.title}>
              <Image source={mediaUrl(item.imageUrl)} style={styles.thumb} contentFit="cover" />
              <Text variant="body" numberOfLines={2} style={{ flex: 1 }}>
                {item.title}
              </Text>
            </Pressable>
          )}
        />
      ) : (
        <View style={{ flex: 1, backgroundColor: colors.bg }}>
          <ProductListing key={`${submitted ?? ''}|${paramsKey}`} q={submitted ?? undefined} category={params.category} initialSort={initialSort} initialBrand={params.brand} />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.gray[100],
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    height: 44,
  },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text, paddingVertical: 0 },
  sugRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.gray[100],
  },
  thumb: { width: 40, height: 40, borderRadius: radii.sm, backgroundColor: colors.gray[100] },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  ai: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.primaryLight,
  },
});
