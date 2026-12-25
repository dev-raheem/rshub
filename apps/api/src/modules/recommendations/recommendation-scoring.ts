/**
 * Pure scoring helpers for recommendations (no I/O) so the ranking rules are unit-testable.
 * Scores are unit-less; only their order matters.
 */

const DAY_MS = 86_400_000;

/** Minimal product facts needed for ranking. */
export interface RankCandidate {
  id: string;
  categoryId: string;
  brandId: string | null;
  pricePaise: number;
  ratingAvg: number;
  ratingCount: number;
  soldCount: number;
}

/** One weighted interaction (view, wishlist, purchase) with a product's category and brand. */
export interface AffinitySignal {
  categoryId: string;
  brandId: string | null;
  weight: number;
}

export interface Affinity {
  /** categoryId → 0..1 (1 = strongest) */
  category: Map<string, number>;
  /** brandId → 0..1 */
  brand: Map<string, number>;
}

/** Signal weights by interaction type (before recency decay). */
export const SIGNAL_WEIGHTS = {
  view: 1,
  wishlist: 3,
  purchase: 4,
} as const;

/** Half-lives (days) of each signal's recency decay. */
export const HALF_LIFE_DAYS = {
  view: 14,
  wishlist: 30,
  purchase: 60,
} as const;

/** Exponential recency decay: 1 for "now", 0.5 after one half-life, and so on. */
export function recencyWeight(at: Date, now: Date, halfLifeDays: number): number {
  const ageDays = Math.max(0, (now.getTime() - at.getTime()) / DAY_MS);
  return Math.pow(0.5, ageDays / halfLifeDays);
}

/** View weight: repeat views count, with diminishing returns. */
export function viewWeight(count: number, viewedAt: Date, now: Date): number {
  return SIGNAL_WEIGHTS.view * Math.log2(1 + Math.max(1, count)) * recencyWeight(viewedAt, now, HALF_LIFE_DAYS.view);
}

function normalise(map: Map<string, number>): Map<string, number> {
  const max = Math.max(0, ...map.values());
  if (max <= 0) return new Map();
  return new Map([...map].map(([k, v]) => [k, v / max]));
}

/** Aggregates signals into normalised category and brand affinities. */
export function buildAffinity(signals: AffinitySignal[]): Affinity {
  const category = new Map<string, number>();
  const brand = new Map<string, number>();
  for (const s of signals) {
    if (!(s.weight > 0)) continue;
    category.set(s.categoryId, (category.get(s.categoryId) ?? 0) + s.weight);
    if (s.brandId) brand.set(s.brandId, (brand.get(s.brandId) ?? 0) + s.weight);
  }
  return { category: normalise(category), brand: normalise(brand) };
}

/** The `n` strongest keys of an affinity map. */
export function topKeys(map: Map<string, number>, n: number): string[] {
  return [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([k]) => k);
}

/** Bayesian average rating shrunk towards `prior` until there are enough ratings. */
export function bayesianRating(avg: number, count: number, prior = 3.5, weight = 5): number {
  return (avg * count + prior * weight) / (count + weight);
}

/** 0..1 popularity/quality blend: sales (log-scaled against the pool's best seller) and rating. */
export function qualityScore(c: Pick<RankCandidate, 'ratingAvg' | 'ratingCount' | 'soldCount'>, maxSold: number): number {
  const sales = maxSold > 0 ? Math.log1p(Math.max(0, c.soldCount)) / Math.log1p(maxSold) : 0;
  const rating = (bayesianRating(c.ratingAvg, c.ratingCount) - 1) / 4;
  return 0.6 * sales + 0.4 * Math.min(1, Math.max(0, rating));
}

export interface PersonalScoreInput {
  affinity: Affinity;
  /** productId → 0..1 normalised co-purchase strength with the user's products */
  coPurchase: Map<string, number>;
  /** products the user already viewed (mildly demoted so the list shows something new) */
  viewed: Set<string>;
  maxSold: number;
}

/** Personalised relevance of one candidate. */
export function personalScore(c: RankCandidate, input: PersonalScoreInput): number {
  const cat = input.affinity.category.get(c.categoryId) ?? 0;
  const brand = c.brandId ? (input.affinity.brand.get(c.brandId) ?? 0) : 0;
  const co = input.coPurchase.get(c.id) ?? 0;
  const score = 1.0 * cat + 0.6 * brand + 0.8 * co + 0.3 * qualityScore(c, input.maxSold);
  return input.viewed.has(c.id) ? score * 0.6 : score;
}

/** Non-personalised "popular / top rated" score. */
export function popularScore(c: RankCandidate, maxSold: number): number {
  return qualityScore(c, maxSold);
}

/**
 * Price proximity inside a ±band (default ±40%) around `basePaise`: 1 at the same price, 0 at the
 * band edge, null outside the band.
 */
export function priceBandScore(pricePaise: number, basePaise: number, band = 0.4): number | null {
  if (basePaise <= 0) return pricePaise <= 0 ? 1 : null;
  const rel = Math.abs(pricePaise - basePaise) / basePaise;
  if (rel > band) return null;
  return 1 - rel / band;
}

export interface SimilarScoreInput {
  base: { id: string; categoryId: string; brandId: string | null; pricePaise: number };
  /** category ids in the base product's own category subtree */
  ownSubtree: Set<string>;
  /** productId → 0..1 normalised co-view strength */
  coView: Map<string, number>;
  maxSold: number;
}

/** Similarity of a candidate to a base product (category, price band, brand, co-views, quality). */
export function similarScore(c: RankCandidate, input: SimilarScoreInput): number {
  const { base } = input;
  const category = c.categoryId === base.categoryId ? 1 : input.ownSubtree.has(c.categoryId) ? 0.7 : 0.4;
  const price = priceBandScore(c.pricePaise, base.pricePaise) ?? -0.5;
  const brand = c.brandId && c.brandId === base.brandId ? 0.4 : 0;
  const co = input.coView.get(c.id) ?? 0;
  return category + 0.5 * price + brand + 0.8 * co + 0.3 * qualityScore(c, input.maxSold);
}

/** Sort by score (desc), breaking ties by sales then id for stable output. */
export function rank<T extends RankCandidate>(items: T[], score: (c: T) => number): T[] {
  return items
    .map((c) => ({ c, s: score(c) }))
    .sort((a, b) => b.s - a.s || b.c.soldCount - a.c.soldCount || a.c.id.localeCompare(b.c.id))
    .map((x) => x.c);
}

/**
 * Greedy brand diversification over an already-ranked list: at most `maxPerBrand` products per
 * brand (unbranded products are not capped). Skipped items are used to fill up only if
 * `fillWithSkipped` is set and the list is short.
 */
export function diversifyByBrand<T extends { id: string; brandId: string | null }>(
  ranked: T[],
  limit: number,
  maxPerBrand = 3,
  fillWithSkipped = false,
): T[] {
  const out: T[] = [];
  const skipped: T[] = [];
  const perBrand = new Map<string, number>();
  const seen = new Set<string>();
  for (const item of ranked) {
    if (out.length >= limit) break;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    if (item.brandId) {
      const n = perBrand.get(item.brandId) ?? 0;
      if (n >= maxPerBrand) {
        skipped.push(item);
        continue;
      }
      perBrand.set(item.brandId, n + 1);
    }
    out.push(item);
  }
  if (fillWithSkipped) for (const item of skipped) if (out.length < limit) out.push(item);
  return out;
}

/** Normalise raw counts to 0..1 by the maximum. */
export function normaliseCounts(rows: { id: string; n: number }[]): Map<string, number> {
  const max = Math.max(0, ...rows.map((r) => Number(r.n)));
  if (max <= 0) return new Map();
  return new Map(rows.map((r) => [r.id, Number(r.n) / max]));
}
