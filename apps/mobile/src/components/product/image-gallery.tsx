import type { ProductImage } from '@rshub/shared';
import { Image } from 'expo-image';
import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { mediaUrl } from '@/lib/config';
import { colors, radii, spacing } from '@/lib/theme';

import { ZoomableImage } from './zoomable-image';

export function ImageGallery({ images, title }: { images: ProductImage[]; title: string }) {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);
  const height = Math.round(width * 0.95);
  const list = images.length ? images : [{ id: 'none', url: '', alt: null, variantId: null }];

  return (
    <View style={{ backgroundColor: colors.white }}>
      <FlatList
        data={list}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(i) => i.id}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item, index: i }) => (
          <Pressable
            onPress={() => item.url && setViewer(i)}
            accessibilityRole="imagebutton"
            accessibilityLabel={`${item.alt ?? title}, image ${i + 1} of ${list.length}. Double tap to view full screen`}
            style={{ width, height }}>
            <Image source={mediaUrl(item.url)} style={{ width, height }} contentFit="contain" transition={150} />
          </Pressable>
        )}
      />
      <View style={styles.counter}>
        <Icon name="expand" size={12} color={colors.white} />
        <Text variant="tiny" color={colors.white}>
          {index + 1}/{list.length}
        </Text>
      </View>
      {list.length > 1 ? (
        <View style={styles.dots}>
          {list.map((img, i) => (
            <View key={img.id} style={[styles.dot, i === index && styles.dotOn]} />
          ))}
        </View>
      ) : null}

      <Modal visible={viewer !== null} animationType="fade" onRequestClose={() => setViewer(null)} statusBarTranslucent>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <SafeAreaView style={styles.viewer}>
            <View style={styles.viewerTop}>
              <Text variant="bodyStrong" color={colors.white}>
                {(viewer ?? 0) + 1} / {list.length}
              </Text>
              <Pressable onPress={() => setViewer(null)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close image viewer">
                <Icon name="close" size={26} color={colors.white} />
              </Pressable>
            </View>
            <View style={{ flex: 1, overflow: 'hidden' }}>
              {viewer !== null ? <ZoomableImage key={viewer} uri={mediaUrl(list[viewer]?.url)} accessibilityLabel={list[viewer]?.alt ?? title} /> : null}
            </View>
            {list.length > 1 ? (
              <FlatList
                horizontal
                data={list}
                keyExtractor={(i) => i.id}
                style={{ flexGrow: 0 }}
                contentContainerStyle={{ gap: spacing.sm, padding: spacing.md }}
                renderItem={({ item, index: i }) => (
                  <Pressable onPress={() => setViewer(i)} accessibilityRole="button" accessibilityLabel={`Image ${i + 1}`}>
                    <Image source={mediaUrl(item.url)} style={[styles.thumb, viewer === i && { borderColor: colors.accent }]} contentFit="cover" />
                  </Pressable>
                )}
              />
            ) : null}
          </SafeAreaView>
        </GestureHandlerRootView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  counter: {
    position: 'absolute',
    right: spacing.md,
    bottom: spacing.xl,
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
    backgroundColor: 'rgba(10,22,51,0.6)',
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 5, paddingVertical: spacing.sm },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.gray[300] },
  dotOn: { width: 16, backgroundColor: colors.primary },
  viewer: { flex: 1, backgroundColor: '#000' },
  viewerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.lg },
  thumb: { width: 56, height: 56, borderRadius: radii.sm, borderWidth: 2, borderColor: 'transparent', backgroundColor: '#222' },
});
