import type { Paginated, Review, ReviewSummary } from '@rshub/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Chip } from '@/components/ui/misc';
import { RatingPill } from '@/components/ui/rating-pill';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { api, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { qk } from '@/lib/query-keys';
import { colors, radii, spacing } from '@/lib/theme';
import { useAuth } from '@/providers/auth';

type ReviewsResponse = Paginated<Review> & { summary: ReviewSummary };
const SORTS = [
  { v: 'recent', l: 'Most recent' },
  { v: 'helpful', l: 'Most helpful' },
  { v: 'rating_high', l: 'Highest' },
  { v: 'rating_low', l: 'Lowest' },
] as const;

export function ReviewsSection({ productId }: { productId: string }) {
  const [sort, setSort] = useState<(typeof SORTS)[number]['v']>('recent');
  const [pageSize, setPageSize] = useState(5);
  const q = useQuery({
    queryKey: [...qk.reviews(productId, sort), pageSize],
    queryFn: () => api.get<ReviewsResponse>(`/products/${productId}/reviews`, { sort, pageSize }),
    placeholderData: (p) => p,
  });
  const s = q.data?.summary;

  return (
    <View>
      <Text variant="h2" accessibilityRole="header" style={{ marginBottom: spacing.md }}>
        Ratings & reviews
      </Text>
      {q.isLoading ? (
        <Skeleton height={80} />
      ) : !s || s.ratingCount === 0 ? (
        <Text variant="body" color={colors.textMuted}>
          No reviews yet. Bought this product? Share your experience from your orders.
        </Text>
      ) : (
        <>
          <View style={styles.summary}>
            <View style={{ alignItems: 'center', width: 90 }}>
              <Text variant="display">{s.ratingAvg.toFixed(1)}</Text>
              <Icon name="star" size={16} color={colors.success} />
              <Text variant="small" color={colors.textMuted} center>
                {s.ratingCount.toLocaleString('en-IN')} ratings
              </Text>
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              {(['5', '4', '3', '2', '1'] as const).map((k) => {
                const n = s.breakdown[k] ?? 0;
                const pct = s.ratingCount ? n / s.ratingCount : 0;
                return (
                  <View key={k} style={styles.barRow} accessible accessibilityLabel={`${k} star: ${n}`}>
                    <Text variant="small" style={{ width: 22 }}>
                      {k}★
                    </Text>
                    <View style={styles.barTrack}>
                      <View style={[styles.barFill, { width: `${Math.round(pct * 100)}%`, backgroundColor: Number(k) >= 3 ? colors.success : colors.warning }]} />
                    </View>
                    <Text variant="small" color={colors.textMuted} style={{ width: 30, textAlign: 'right' }}>
                      {n}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
          <View style={styles.chips}>
            {SORTS.map((o) => (
              <Chip key={o.v} label={o.l} selected={sort === o.v} onPress={() => setSort(o.v)} />
            ))}
          </View>
          {(q.data?.items ?? []).map((r) => (
            <ReviewItem key={r.id} review={r} />
          ))}
          {q.data && q.data.total > q.data.items.length ? (
            <Pressable onPress={() => setPageSize((n) => Math.min(50, n + 10))} style={{ paddingVertical: spacing.md }} accessibilityRole="button">
              <Text variant="bodyStrong" color={colors.primary}>
                Show more reviews ({q.data.total - q.data.items.length} more)
              </Text>
            </Pressable>
          ) : null}
        </>
      )}
    </View>
  );
}

function ReviewItem({ review }: { review: Review }) {
  const { isAuthenticated } = useAuth();
  const [count, setCount] = useState(review.helpfulCount);
  const [voted, setVoted] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const helpful = useMutation({
    mutationFn: () => api.post(`/reviews/${review.id}/helpful`),
    onSuccess: () => {
      haptic.tap();
      setVoted(true);
      setCount((c) => c + 1);
    },
    onError: (e) => setErr(errorMessage(e)),
  });
  return (
    <View style={styles.review}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <RatingPill rating={review.rating} />
        {review.title ? (
          <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
            {review.title}
          </Text>
        ) : null}
      </View>
      {review.body ? (
        <Text variant="body" style={{ marginTop: spacing.xs }}>
          {review.body}
        </Text>
      ) : null}
      <View style={styles.reviewMeta}>
        <Text variant="small" color={colors.textMuted}>
          {review.author} · {formatDate(review.createdAt)}
        </Text>
        {review.verifiedPurchase ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Icon name="verified" size={12} color={colors.success} />
            <Text variant="tiny" color={colors.success}>
              Verified purchase
            </Text>
          </View>
        ) : null}
      </View>
      <Pressable
        onPress={() => (isAuthenticated ? helpful.mutate() : router.push('/login'))}
        disabled={voted || helpful.isPending}
        accessibilityRole="button"
        accessibilityLabel={`Mark review as helpful, ${count} found it helpful`}
        style={styles.helpful}>
        <Text variant="smallStrong" color={voted ? colors.success : colors.gray[600]}>
          {voted ? 'Thanks for your feedback' : 'Helpful'} {count ? `(${count})` : ''}
        </Text>
      </Pressable>
      {err ? (
        <Text variant="small" color={colors.danger}>
          {err}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', gap: spacing.lg, alignItems: 'center', marginBottom: spacing.md },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  barTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.gray[100], overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.sm },
  review: { paddingVertical: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  reviewMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm },
  helpful: { alignSelf: 'flex-start', marginTop: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radii.pill, paddingHorizontal: spacing.md, paddingVertical: 4 },
});
