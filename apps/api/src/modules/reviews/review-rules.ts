import type { OrderStatus, ReviewSummary } from '@rshub/shared';

/**
 * Order-item statuses that prove the customer received the product: DELIVERED and every
 * after-sales state that can only follow a delivery.
 */
export const REVIEW_ELIGIBLE_ITEM_STATUSES = [
  'DELIVERED',
  'RETURN_REQUESTED',
  'RETURN_APPROVED',
  'RETURNED',
  'REFUND_INITIATED',
  'REFUNDED',
] as const satisfies readonly OrderStatus[];

export const REVIEW_SORTS = ['recent', 'helpful', 'rating_high', 'rating_low'] as const;
export type ReviewSort = (typeof REVIEW_SORTS)[number];

export const ReviewErrorCode = {
  REVIEW_NOT_ELIGIBLE: 'REVIEW_NOT_ELIGIBLE',
  REVIEW_EXISTS: 'REVIEW_EXISTS',
  REVIEW_STATUS: 'INVALID_REVIEW_STATUS',
  OWN_REVIEW: 'CANNOT_VOTE_OWN_REVIEW',
} as const;

/**
 * Public author label: first name + initial of the last name ("Asha Verma" → "Asha V.").
 * Erased accounts are shown as "RSHUB Customer".
 */
export function reviewAuthorName(name: string | null | undefined, status?: string): string {
  if (status === 'DELETED') return 'RSHUB Customer';
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RSHUB Customer';
  const first = parts[0]!;
  if (parts.length === 1) return first;
  const last = parts[parts.length - 1]!;
  return `${first} ${last.charAt(0).toUpperCase()}.`;
}

/** Build a ReviewSummary from per-rating counts of APPROVED reviews. */
export function buildSummary(counts: { rating: number; count: number }[]): ReviewSummary {
  const breakdown: ReviewSummary['breakdown'] = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
  let total = 0;
  let sum = 0;
  for (const { rating, count } of counts) {
    if (rating < 1 || rating > 5 || count <= 0) continue;
    breakdown[String(rating) as keyof ReviewSummary['breakdown']] += count;
    total += count;
    sum += rating * count;
  }
  return { ratingAvg: total ? Math.round((sum / total) * 10) / 10 : 0, ratingCount: total, breakdown };
}

/** Prisma orderBy for a public sort option (ties broken by newest, then id for stable paging). */
export function reviewOrderBy(sort: ReviewSort): Record<string, 'asc' | 'desc'>[] {
  switch (sort) {
    case 'helpful':
      return [{ helpfulCount: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }];
    case 'rating_high':
      return [{ rating: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }];
    case 'rating_low':
      return [{ rating: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }];
    default:
      return [{ createdAt: 'desc' }, { id: 'asc' }];
  }
}

/** Redis set holding the ids of users who voted a review helpful. */
export const helpfulVotesKey = (reviewId: string) => `review:helpful:${reviewId}`;
