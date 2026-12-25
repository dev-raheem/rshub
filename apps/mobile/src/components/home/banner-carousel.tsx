import type { Banner } from '@rshub/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { mediaUrl } from '@/lib/config';
import { toAppHref } from '@/lib/links';
import { colors, radii, spacing } from '@/lib/theme';

export function BannerCarousel({ banners }: { banners: Banner[] }) {
  const { width } = useWindowDimensions();
  const itemW = width - spacing.lg * 2;
  const height = Math.round(itemW * 0.56);
  const ref = useRef<FlatList<Banner>>(null);
  const [index, setIndex] = useState(0);
  const interacting = useRef(false);

  useEffect(() => {
    if (banners.length < 2) return;
    const t = setInterval(() => {
      if (interacting.current) return;
      setIndex((i) => {
        const next = (i + 1) % banners.length;
        ref.current?.scrollToOffset({ offset: next * (itemW + spacing.sm), animated: true });
        return next;
      });
    }, 4500);
    return () => clearInterval(t);
  }, [banners.length, itemW]);

  return (
    <View>
      <FlatList
        ref={ref}
        data={banners}
        horizontal
        decelerationRate="fast"
        snapToInterval={itemW + spacing.sm}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.sm }}
        keyExtractor={(b) => b.id}
        getItemLayout={(_, i) => ({ length: itemW + spacing.sm, offset: (itemW + spacing.sm) * i, index: i })}
        onScrollBeginDrag={() => (interacting.current = true)}
        onMomentumScrollEnd={(e) => {
          interacting.current = false;
          setIndex(Math.round(e.nativeEvent.contentOffset.x / (itemW + spacing.sm)));
        }}
        renderItem={({ item }) => {
          const href = toAppHref(item.linkUrl);
          return (
            <Pressable
              onPress={() => href && router.push(href)}
              disabled={!href}
              accessibilityRole={href ? 'link' : 'image'}
              accessibilityLabel={`${item.title}${item.subtitle ? `. ${item.subtitle}` : ''}`}
              style={[styles.banner, { width: itemW, height, backgroundColor: item.bgColor ?? colors.primary }]}>
              <Image source={mediaUrl(item.mobileImageUrl ?? item.imageUrl)} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
              <LinearGradient colors={['rgba(10,22,51,0)', 'rgba(10,22,51,0.82)']} style={styles.shade} />
              <View style={styles.copy}>
                <Text variant="h1" color={colors.white} numberOfLines={2}>
                  {item.title}
                </Text>
                {item.subtitle ? (
                  <Text variant="small" color={colors.gray[200]} numberOfLines={2}>
                    {item.subtitle}
                  </Text>
                ) : null}
                {item.ctaLabel ? (
                  <View style={styles.cta}>
                    <Text variant="smallStrong" color={colors.white}>
                      {item.ctaLabel}
                    </Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        }}
      />
      {banners.length > 1 ? (
        <View style={styles.dots}>
          {banners.map((b, i) => (
            <View key={b.id} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function PromoStrip({ banners }: { banners: Banner[] }) {
  const { width } = useWindowDimensions();
  return (
    <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
      {banners.map((b) => {
        const href = toAppHref(b.linkUrl);
        return (
          <Pressable
            key={b.id}
            onPress={() => href && router.push(href)}
            accessibilityRole="link"
            accessibilityLabel={b.title}
            style={[styles.strip, { height: Math.round((width - spacing.lg * 2) * 0.32), backgroundColor: b.bgColor ?? colors.accent }]}>
            <Image source={mediaUrl(b.mobileImageUrl ?? b.imageUrl)} style={StyleSheet.absoluteFill} contentFit="cover" />
            <LinearGradient colors={['rgba(10,22,51,0.78)', 'rgba(10,22,51,0.05)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
            <View style={{ padding: spacing.lg, maxWidth: '70%' }}>
              <Text variant="h3" color={colors.white} numberOfLines={2}>
                {b.title}
              </Text>
              {b.subtitle ? (
                <Text variant="small" color={colors.gray[200]} numberOfLines={2}>
                  {b.subtitle}
                </Text>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { borderRadius: radii.lg, overflow: 'hidden', justifyContent: 'flex-end' },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, top: '35%' },
  copy: { padding: spacing.lg, gap: spacing.xs },
  cta: {
    alignSelf: 'flex-start',
    backgroundColor: colors.accent,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 1,
    marginTop: spacing.xs,
  },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 5, marginTop: spacing.sm },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.gray[300] },
  dotActive: { width: 18, backgroundColor: colors.primary },
  strip: { borderRadius: radii.lg, overflow: 'hidden', justifyContent: 'center' },
});
