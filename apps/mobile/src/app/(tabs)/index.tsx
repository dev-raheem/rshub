import type { BrandSummary, HomePage, HomeSection, ProductCard } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BannerCarousel, PromoStrip } from '@/components/home/banner-carousel';
import { Countdown } from '@/components/home/countdown';
import { ProductRail } from '@/components/product-rail';
import { Icon } from '@/components/ui/icon';
import { SectionHeader } from '@/components/ui/misc';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { api } from '@/lib/api';
import { mediaUrl } from '@/lib/config';
import { toAppHref } from '@/lib/links';
import { qk } from '@/lib/query-keys';
import { colors, radii, shadow, spacing } from '@/lib/theme';
import { useAuth } from '@/providers/auth';

interface RecommendationList {
  items: ProductCard[];
  personalized: boolean;
}

function go(url: string | null | undefined) {
  const href = toAppHref(url);
  if (href) router.push(href);
}

export default function HomeScreen() {
  const home = useQuery({ queryKey: qk.home, queryFn: () => api.get<HomePage>('/home') });
  const [refreshing, setRefreshing] = useState(false);
  const [now] = useState(Date.now);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await home.refetch();
    setRefreshing(false);
  }, [home]);

  const sections = (home.data?.sections ?? []).filter(
    (s) => s.type !== 'FLASH_SALE' || !s.endsAt || new Date(s.endsAt).getTime() > now,
  );

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.white }}>
      <HomeHeader />
      <FlatList
        style={{ backgroundColor: colors.bg }}
        data={sections}
        keyExtractor={(s) => s.id}
        renderItem={({ item }) => <Section section={item} />}
        ItemSeparatorComponent={() => <View style={{ height: spacing.xxl }} />}
        contentContainerStyle={{ paddingTop: spacing.md, paddingBottom: spacing.huge }}
        initialNumToRender={4}
        windowSize={7}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
        ListEmptyComponent={
          home.isLoading ? (
            <HomeSkeleton />
          ) : home.isError ? (
            <ErrorState error={home.error} onRetry={() => home.refetch()} />
          ) : undefined
        }
        ListFooterComponent={home.data ? <AssistantPromo /> : undefined}
      />
    </SafeAreaView>
  );
}

function HomeHeader() {
  const { user } = useAuth();
  return (
    <View style={styles.header}>
      <View style={styles.headerTop}>
        <View style={styles.brandRow}>
          <Image source={require('../../../assets/images/logo-mark.png')} style={styles.logo} accessibilityLabel="RSHUB" />
          <View>
            <Text variant="h2" color={colors.navy}>
              RS<Text variant="h2" color={colors.accent}>HUB</Text>
            </Text>
            <Text variant="tiny" color={colors.textMuted}>
              {user ? `Hi ${user.name.split(' ')[0]}, welcome back` : 'Har Zaroorat, Ek Hi Hub!'}
            </Text>
          </View>
        </View>
        <Pressable
          onPress={() => router.push('/assistant')}
          style={styles.headerBtn}
          accessibilityRole="button"
          accessibilityLabel="Open AI shopping assistant">
          <Icon name="sparkles" size={20} color={colors.primary} />
        </Pressable>
        <Pressable
          onPress={() => router.push('/account/notifications')}
          style={styles.headerBtn}
          accessibilityRole="button"
          accessibilityLabel="Notifications">
          <Icon name="bell" size={20} color={colors.navy} />
        </Pressable>
      </View>
      <Pressable
        onPress={() => router.push('/search?focus=1')}
        style={styles.search}
        accessibilityRole="search"
        accessibilityLabel="Search for products, brands and more">
        <Icon name="search" size={18} color={colors.textMuted} />
        <Text variant="body" color={colors.textMuted}>
          Search for products, brands and more
        </Text>
      </Pressable>
    </View>
  );
}

function Section({ section }: { section: HomeSection }) {
  switch (section.type) {
    case 'HERO_BANNERS':
      return section.banners?.length ? <BannerCarousel banners={section.banners} /> : null;
    case 'PROMO_STRIP':
      return section.banners?.length ? (
        <View>
          <SectionHeader title={section.title} subtitle={section.subtitle} />
          <PromoStrip banners={section.banners} />
        </View>
      ) : null;
    case 'FEATURED_CATEGORIES':
      return <CategoryStrip section={section} />;
    case 'TOP_BRANDS':
      return <BrandStrip title={section.title} brands={section.brands ?? []} />;
    case 'RECOMMENDED':
      return <RecommendedSection section={section} />;
    case 'RECENTLY_VIEWED':
      return <RecentlyViewedSection section={section} />;
    case 'FLASH_SALE':
      if (!section.products?.length) return null;
      return (
        <View style={styles.flash}>
          <View style={styles.flashHead}>
            <Icon name="bolt" size={20} color={colors.accent} />
            <Text variant="h2" style={{ flex: 1 }} accessibilityRole="header">
              {section.title}
            </Text>
            {section.endsAt ? <Countdown endsAt={section.endsAt} /> : null}
          </View>
          <ProductRail products={section.products} />
        </View>
      );
    default:
      if (!section.products?.length) return null;
      return (
        <View>
          <SectionHeader
            title={section.title}
            subtitle={section.subtitle}
            onAction={toAppHref(section.viewAllUrl) ? () => go(section.viewAllUrl) : undefined}
          />
          <ProductRail products={section.products} />
        </View>
      );
  }
}

function CategoryStrip({ section }: { section: HomeSection }) {
  const cats = section.categories ?? [];
  if (!cats.length) return null;
  return (
    <View>
      <SectionHeader title={section.title} onAction={() => router.push('/categories')} />
      <FlatList
        horizontal
        data={cats}
        keyExtractor={(c) => c.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md }}
        getItemLayout={(_, i) => ({ length: 76 + spacing.md, offset: (76 + spacing.md) * i, index: i })}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(`/c/${item.slug}`)}
            style={styles.cat}
            accessibilityRole="link"
            accessibilityLabel={item.name}>
            <View style={styles.catImg}>
              <Image source={mediaUrl(item.imageUrl)} style={{ width: '100%', height: '100%' }} contentFit="cover" />
            </View>
            <Text variant="tiny" center numberOfLines={2} style={{ marginTop: spacing.xs }}>
              {item.name}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}

function BrandStrip({ title, brands }: { title: string; brands: BrandSummary[] }) {
  if (!brands.length) return null;
  return (
    <View>
      <SectionHeader title={title} />
      <FlatList
        horizontal
        data={brands}
        keyExtractor={(b) => b.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md }}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(`/search?brand=${encodeURIComponent(item.slug)}`)}
            style={styles.brand}
            accessibilityRole="link"
            accessibilityLabel={`Shop ${item.name}`}>
            {item.logoUrl ? (
              <Image source={mediaUrl(item.logoUrl)} style={styles.brandLogo} contentFit="contain" />
            ) : null}
            <Text variant="smallStrong" numberOfLines={1}>
              {item.name}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}

function RecommendedSection({ section }: { section: HomeSection }) {
  const { status } = useAuth();
  const q = useQuery({
    queryKey: [...qk.forYou, status],
    queryFn: () => api.get<RecommendationList>('/recommendations/for-you', { limit: 12 }),
    enabled: status !== 'loading',
  });
  if (q.isSuccess && !q.data.items.length) return null;
  if (q.isError) return null;
  return (
    <View>
      <SectionHeader
        title={section.title}
        subtitle={q.data?.personalized ? 'Picked for you based on your activity' : section.subtitle}
      />
      <ProductRail products={q.data?.items} loading={q.isLoading} />
    </View>
  );
}

function RecentlyViewedSection({ section }: { section: HomeSection }) {
  const { isAuthenticated } = useAuth();
  const q = useQuery({
    queryKey: qk.recentlyViewed,
    queryFn: () => api.get<ProductCard[]>('/me/recently-viewed'),
    enabled: isAuthenticated,
  });
  if (!isAuthenticated || !q.data?.length) return null;
  return (
    <View>
      <SectionHeader title={section.title} subtitle={section.subtitle} />
      <ProductRail products={q.data} />
    </View>
  );
}

function AssistantPromo() {
  return (
    <Pressable
      onPress={() => router.push('/assistant')}
      style={styles.promo}
      accessibilityRole="button"
      accessibilityLabel="Ask the RSHUB AI shopping assistant">
      <View style={styles.promoIcon}>
        <Icon name="sparkles" size={24} color={colors.white} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="h3" color={colors.white}>
          Not sure what to buy?
        </Text>
        <Text variant="small" color={colors.gray[300]}>
          Ask our AI assistant — &ldquo;best phone under ₹15,000&rdquo;
        </Text>
      </View>
      <Icon name="chevronRight" size={18} color={colors.white} />
    </Pressable>
  );
}

function HomeSkeleton() {
  return (
    <View style={{ paddingHorizontal: spacing.lg, gap: spacing.xl }}>
      <Skeleton height={190} radius={radii.lg} />
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} width={68} height={68} radius={34} />
        ))}
      </View>
      <Skeleton height={20} width="40%" />
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Skeleton width={158} height={260} radius={radii.md} />
        <Skeleton width={158} height={260} radius={radii.md} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.white,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  brandRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  logo: { width: 36, height: 36, borderRadius: radii.sm },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.gray[50],
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.gray[100],
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    height: 44,
  },
  flash: {
    backgroundColor: colors.accentLight,
    paddingVertical: spacing.lg,
  },
  flashHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.md,
  },
  cat: { width: 76, alignItems: 'center' },
  catImg: {
    width: 68,
    height: 68,
    borderRadius: 34,
    overflow: 'hidden',
    backgroundColor: colors.primaryLight,
    borderWidth: 2,
    borderColor: colors.white,
    ...shadow.card,
  },
  brand: {
    width: 110,
    height: 84,
    backgroundColor: colors.white,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.sm,
    gap: spacing.xs,
    ...shadow.card,
  },
  brandLogo: { width: 72, height: 36 },
  promo: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.xxl,
    backgroundColor: colors.navy,
    borderRadius: radii.lg,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  promoIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
