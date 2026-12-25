import { BRAND } from '@rshub/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, radii, spacing } from '@/lib/theme';

import { Button } from './ui/button';
import { Icon, type IconName } from './ui/icon';
import { Text } from './ui/text';

const SLIDES: { key: string; icon: IconName; title: string; body: string }[] = [
  {
    key: 'hub',
    icon: 'store',
    title: BRAND.tagline,
    body: 'Mobiles, fashion, home, beauty and more from trusted Indian sellers — all in one app.',
  },
  {
    key: 'pay',
    icon: 'shield',
    title: 'Pay your way, safely',
    body: 'UPI, cards and netbanking via Razorpay, or Cash on Delivery. Easy returns on eligible items.',
  },
  {
    key: 'track',
    icon: 'truck',
    title: 'Track every order',
    body: 'Live delivery updates, instant support and an AI shopping assistant to help you choose.',
  },
];

export function Onboarding({ onDone }: { onDone: () => void }) {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const list = useRef<FlatList>(null);
  const last = index === SLIDES.length - 1;

  return (
    <LinearGradient colors={[colors.navy, '#13285F']} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }}>
        <View style={styles.top}>
          <View style={styles.brand}>
            <Image source={require('../../assets/images/logo-mark.png')} style={styles.logo} accessibilityLabel="RSHUB" />
            <Text variant="h2" color={colors.white}>
              RS<Text variant="h2" color={colors.accent}>HUB</Text>
            </Text>
          </View>
          {!last ? (
            <Pressable onPress={onDone} accessibilityRole="button" hitSlop={10}>
              <Text variant="bodyMedium" color={colors.gray[300]}>
                Skip
              </Text>
            </Pressable>
          ) : null}
        </View>
        <FlatList
          ref={list}
          data={SLIDES}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(s) => s.key}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => (
            <View style={[styles.slide, { width }]}>
              <View style={styles.iconRing}>
                <View style={styles.iconCircle}>
                  <Icon name={item.icon} size={64} color={colors.white} />
                </View>
              </View>
              <Text variant="display" color={colors.white} center accessibilityRole="header">
                {item.title}
              </Text>
              <Text variant="body" color={colors.gray[300]} center style={styles.body}>
                {item.body}
              </Text>
            </View>
          )}
        />
        <View style={styles.bottom}>
          <View style={styles.dots} accessibilityLabel={`Slide ${index + 1} of ${SLIDES.length}`}>
            {SLIDES.map((s, i) => (
              <View key={s.key} style={[styles.dot, i === index && styles.dotActive]} />
            ))}
          </View>
          <Button
            title={last ? 'Start shopping' : 'Next'}
            variant="accent"
            size="lg"
            fullWidth
            onPress={() => {
              if (last) onDone();
              else list.current?.scrollToIndex({ index: index + 1, animated: true });
              if (!last) setIndex(index + 1);
            }}
          />
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.xl },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  logo: { width: 34, height: 34, borderRadius: radii.sm },
  slide: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xxxl },
  iconRing: {
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xxxl,
  },
  iconCircle: {
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { marginTop: spacing.md, fontSize: 16, lineHeight: 24 },
  bottom: { padding: spacing.xl, gap: spacing.xl },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.3)' },
  dotActive: { width: 24, backgroundColor: colors.accent },
});
