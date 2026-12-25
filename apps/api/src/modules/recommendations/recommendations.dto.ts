import type { ProductCard } from '@rshub/shared';

/** How a recommendation list was built (documented in docs/api/ai.md). */
export type RecommendationStrategy = 'personalized' | 'popular' | 'similar' | 'co-purchase' | 'category' | 'mixed';

/** Response of every GET /recommendations/* endpoint. */
export interface RecommendationList {
  /** live product cards (public, in stock), best first */
  items: ProductCard[];
  /** true only when built from the signed-in user's own activity (personalisation enabled) */
  personalized: boolean;
  strategy: RecommendationStrategy;
}
