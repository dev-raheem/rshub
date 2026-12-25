import { buildSummary, reviewAuthorName, reviewOrderBy } from './review-rules.js';
import { reviewUpdateSchema } from './reviews.schemas.js';

describe('review rules', () => {
  it('shows first name + last initial', () => {
    expect(reviewAuthorName('Asha Verma')).toBe('Asha V.');
    expect(reviewAuthorName('  rahul  kumar singh ')).toBe('rahul S.');
    expect(reviewAuthorName('Madhu')).toBe('Madhu');
    expect(reviewAuthorName('')).toBe('RSHUB Customer');
    expect(reviewAuthorName('Deleted user', 'DELETED')).toBe('RSHUB Customer');
  });

  it('builds a summary with a full 1–5 breakdown and 1-decimal average', () => {
    expect(buildSummary([])).toEqual({ ratingAvg: 0, ratingCount: 0, breakdown: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 } });
    expect(
      buildSummary([
        { rating: 5, count: 2 },
        { rating: 4, count: 1 },
      ]),
    ).toEqual({ ratingAvg: 4.7, ratingCount: 3, breakdown: { '1': 0, '2': 0, '3': 0, '4': 1, '5': 2 } });
  });

  it('maps sort options to stable orderings', () => {
    expect(reviewOrderBy('recent')[0]).toEqual({ createdAt: 'desc' });
    expect(reviewOrderBy('helpful')[0]).toEqual({ helpfulCount: 'desc' });
    expect(reviewOrderBy('rating_high')[0]).toEqual({ rating: 'desc' });
    expect(reviewOrderBy('rating_low')[0]).toEqual({ rating: 'asc' });
    for (const s of ['recent', 'helpful', 'rating_high', 'rating_low'] as const) expect(reviewOrderBy(s).at(-1)).toEqual({ id: 'asc' });
  });

  it('PATCH schema has no defaults (partial updates keep images)', () => {
    expect(reviewUpdateSchema.parse({ rating: 3 })).toEqual({ rating: 3 });
    expect(reviewUpdateSchema.parse({ title: null })).toEqual({ title: null });
    expect(reviewUpdateSchema.safeParse({}).success).toBe(false);
    expect(reviewUpdateSchema.safeParse({ rating: 6 }).success).toBe(false);
  });
});
