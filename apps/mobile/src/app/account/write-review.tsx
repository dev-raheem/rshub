import { reviewSchema } from '@rshub/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AuthGate } from '@/components/auth-gate';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { EmptyState, InlineError } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { api, errorMessage } from '@/lib/api';
import { mediaUrl } from '@/lib/config';
import { haptic } from '@/lib/haptics';
import { colors, fonts, radii, spacing } from '@/lib/theme';

const LABELS = ['', 'Terrible', 'Bad', 'Okay', 'Good', 'Excellent'];

export default function WriteReviewScreen() {
  return (
    <AuthGate>
      <ReviewForm />
    </AuthGate>
  );
}

function ReviewForm() {
  const { productId, title, image } = useLocalSearchParams<{ productId: string; title?: string; image?: string }>();
  const qc = useQueryClient();
  const [rating, setRating] = useState(0);
  const [heading, setHeading] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    const parsed = reviewSchema.safeParse({ rating, title: heading.trim() || undefined, body: body.trim() || undefined });
    if (!parsed.success || rating < 1) {
      setError(rating < 1 ? 'Tap the stars to rate this product' : (parsed.error?.issues[0]?.message ?? 'Check your review and try again'));
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await api.post(`/products/${productId}/reviews`, parsed.data);
      haptic.success();
      void qc.invalidateQueries({ queryKey: ['order'] });
      void qc.invalidateQueries({ queryKey: ['reviews', productId] });
      setDone(true);
    } catch (e) {
      haptic.error();
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Screen>
        <EmptyState icon="checkCircle" title="Thanks for your review!" message="It will appear on the product page once it has been checked by our team." actionLabel="Done" onAction={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen scroll keyboard footer={<Button title="Submit review" size="lg" loading={busy} onPress={submit} fullWidth />}>
      <View style={styles.product}>
        {image ? <Image source={mediaUrl(image)} style={styles.img} contentFit="cover" /> : null}
        <Text variant="bodyMedium" style={{ flex: 1 }} numberOfLines={2}>
          {title}
        </Text>
      </View>
      <InlineError message={error} />
      <Text variant="h3" center>
        How would you rate it?
      </Text>
      <View
        style={styles.stars}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Rating"
        accessibilityHint="Swipe up or down to change the rating"
        accessibilityValue={{ min: 0, max: 5, now: rating, text: rating ? `${rating} of 5 stars, ${LABELS[rating]}` : 'Not rated' }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'increment') setRating((r) => Math.min(5, r + 1));
          if (e.nativeEvent.actionName === 'decrement') setRating((r) => Math.max(1, r - 1));
        }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable
            key={n}
            onPress={() => {
              haptic.select();
              setRating(n);
            }}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}>
            <Icon name="star" size={40} color={n <= rating ? colors.warning : colors.gray[300]} />
          </Pressable>
        ))}
      </View>
      <Text variant="bodyStrong" center color={colors.textMuted} style={{ marginBottom: spacing.xl, minHeight: 20 }}>
        {LABELS[rating]}
      </Text>
      <Input label="Title (optional)" value={heading} onChangeText={setHeading} maxLength={120} placeholder="Sum up your experience" />
      <Text variant="smallStrong" color={colors.gray[700]} style={{ marginBottom: 6 }}>
        Your review (optional)
      </Text>
      <TextInput
        value={body}
        onChangeText={setBody}
        placeholder="What did you like or dislike? How was the quality?"
        placeholderTextColor={colors.textSubtle}
        multiline
        maxLength={4000}
        style={styles.textarea}
        accessibilityLabel="Your review"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  product: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.white, padding: spacing.md, borderRadius: radii.md, marginBottom: spacing.xl },
  img: { width: 56, height: 56, borderRadius: radii.sm, backgroundColor: colors.gray[100] },
  stars: { flexDirection: 'row', justifyContent: 'center', gap: spacing.md, marginVertical: spacing.md },
  textarea: { minHeight: 120, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.md, fontFamily: fonts.regular, fontSize: 14, color: colors.text, backgroundColor: colors.white, textAlignVertical: 'top' },
});
