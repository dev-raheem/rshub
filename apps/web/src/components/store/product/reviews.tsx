'use client';

import type { Paginated, Review, ReviewSummary } from '@rshub/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, MessageSquareText, Star, ThumbsUp } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';
import { Stars } from '@/components/ui/rating';
import { Skeleton } from '@/components/ui/skeleton';
import { SmartImage } from '@/components/ui/smart-image';
import { useSession } from '@/hooks/use-session';
import { api, errorMessage } from '@/lib/api';
import { cn, formatDate } from '@/lib/utils';
import { ratingShares } from '../lib/format';
import { loginHref } from '../lib/routes';
import type { HelpfulVote } from '../lib/types';

type ReviewsPage = Paginated<Review> & { summary?: ReviewSummary };
const SORTS = [
  { value: 'recent', label: 'Most recent' },
  { value: 'helpful', label: 'Most helpful' },
  { value: 'rating_high', label: 'Highest rating' },
  { value: 'rating_low', label: 'Lowest rating' },
] as const;
type Sort = (typeof SORTS)[number]['value'];

function ReviewCard({ review, onHelpful, voted, pending }: { review: Review; onHelpful: () => void; voted: boolean; pending: boolean }) {
  const [viewer, setViewer] = useState<string | null>(null);
  return (
    <li className="py-5">
      <div className="flex items-center gap-2">
        <span className={cn('inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-bold text-white', review.rating >= 4 ? 'bg-success-500' : review.rating >= 3 ? 'bg-amber-500' : 'bg-danger-500')}>
          {review.rating} <Star className="size-3 fill-current" aria-hidden />
          <span className="sr-only"> out of 5</span>
        </span>
        {review.title && <h3 className="text-sm font-bold text-navy-900">{review.title}</h3>}
      </div>
      {review.body && <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-gray-700">{review.body}</p>}
      {review.images.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Review photos">
          {review.images.map((src, i) => (
            <li key={src}>
              <button type="button" onClick={() => setViewer(src)} className="relative block size-16 overflow-hidden rounded-lg border border-gray-100" aria-label={`Open review photo ${i + 1}`}>
                <SmartImage src={src} alt="" fill sizes="64px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-navy-800">{review.author}</span>
          {review.verifiedPurchase && (
            <span className="inline-flex items-center gap-1 text-success-500">
              <BadgeCheck className="size-3.5" aria-hidden /> Certified buyer
            </span>
          )}
          <span>· {formatDate(review.createdAt)}</span>
        </p>
        <button
          type="button"
          onClick={onHelpful}
          disabled={voted || pending}
          aria-pressed={voted}
          className={cn('inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold transition-colors', voted ? 'border-brand-200 bg-brand-50 text-brand-700' : 'border-gray-200 text-gray-600 hover:border-brand-400 hover:text-brand-700')}
        >
          <ThumbsUp className="size-3.5" aria-hidden /> Helpful{review.helpfulCount > 0 ? ` (${review.helpfulCount})` : ''}
        </button>
      </div>
      <Dialog open={!!viewer} onOpenChange={(o) => !o && setViewer(null)} title="Review photo" size="lg">
        {viewer && (
          <div className="relative aspect-square w-full">
            <SmartImage src={viewer} alt="Photo shared by the reviewer" fill sizes="(max-width: 768px) 100vw, 640px" className="object-contain" />
          </div>
        )}
      </Dialog>
    </li>
  );
}

/** Ratings & reviews: summary bars (click to filter), sort, star filter, pagination, helpful votes. */
export function Reviews({ productId, fallbackSummary }: { productId: string; fallbackSummary: ReviewSummary }) {
  const [sort, setSort] = useState<Sort>('recent');
  const [rating, setRating] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [voted, setVoted] = useState<Set<string>>(new Set());
  const { user } = useSession();
  const router = useRouter();
  const qc = useQueryClient();
  const key = ['reviews', productId, sort, rating, page] as const;

  const q = useQuery({
    queryKey: key,
    queryFn: () => api<ReviewsPage>(`/products/${encodeURIComponent(productId)}/reviews`, { query: { sort, rating, page, pageSize: 10 } }),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

  const helpful = useMutation({
    mutationFn: (id: string) => api<HelpfulVote>(`/reviews/${encodeURIComponent(id)}/helpful`, { method: 'POST' }),
    onSuccess: (res, id) => {
      setVoted((s) => new Set(s).add(id));
      qc.setQueryData<ReviewsPage>(key, (old) => (old ? { ...old, items: old.items.map((r) => (r.id === id ? { ...r, helpfulCount: res.helpfulCount } : r)) } : old));
      if (res.counted) toast.success('Thanks for your feedback');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const vote = (id: string) => {
    if (!user) {
      router.push(loginHref(`${window.location.pathname}${window.location.search}#reviews`));
      return;
    }
    helpful.mutate(id);
  };

  const summary = q.data?.summary ?? fallbackSummary;
  const shares = ratingShares(summary.breakdown);

  return (
    <div className="grid gap-8 lg:grid-cols-[300px_minmax(0,1fr)]">
      <div>
        <div className="flex items-end gap-3">
          <span className="font-display text-5xl font-extrabold text-navy-900">{summary.ratingCount ? summary.ratingAvg.toFixed(1) : '–'}</span>
          <div className="pb-1.5">
            <Stars value={summary.ratingAvg} />
            <p className="mt-1 text-xs text-gray-500">
              {summary.ratingCount.toLocaleString('en-IN')} rating{summary.ratingCount === 1 ? '' : 's'}
            </p>
          </div>
        </div>
        <ul className="mt-5 space-y-1.5" aria-label="Filter reviews by rating">
          {shares.map((s) => (
            <li key={s.star}>
              <button
                type="button"
                disabled={s.count === 0}
                aria-pressed={rating === s.star}
                onClick={() => {
                  setRating((r) => (r === s.star ? null : s.star));
                  setPage(1);
                }}
                className={cn('flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-xs transition-colors disabled:cursor-default', rating === s.star ? 'bg-brand-50' : 'enabled:hover:bg-gray-50')}
                aria-label={`${s.star} star: ${s.count} reviews`}
              >
                <span className="flex w-7 items-center gap-0.5 font-semibold text-navy-800">
                  {s.star}
                  <Star className="size-3 fill-amber-400 text-amber-400" aria-hidden />
                </span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100">
                  <span className={cn('block h-full rounded-full', s.star >= 4 ? 'bg-success-500' : s.star === 3 ? 'bg-amber-400' : 'bg-danger-500')} style={{ width: `${s.percent}%` }} />
                </span>
                <span className="w-9 text-right text-gray-500 tabular-nums">{s.count.toLocaleString('en-IN')}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-5 rounded-xl bg-gray-50 p-3 text-xs text-gray-600">Bought this product? You can rate and review it from your orders once it has been delivered.</p>
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
          <p className="text-sm text-gray-500">
            {rating ? (
              <>
                Showing {rating}★ reviews ·{' '}
                <button type="button" className="font-semibold text-brand-600 hover:underline" onClick={() => setRating(null)}>
                  Show all
                </button>
              </>
            ) : (
              'Customer reviews'
            )}
          </p>
          <label className="flex items-center gap-2 text-sm text-gray-500">
            Sort
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as Sort);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-gray-200 bg-white px-2 text-sm font-semibold text-navy-900 focus:border-brand-600 focus:ring-4 focus:ring-brand-100 focus:outline-none"
            >
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {q.isLoading ? (
          <ul className="divide-y divide-gray-100" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <li key={i} className="space-y-2 py-5">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-3/4" />
              </li>
            ))}
          </ul>
        ) : q.isError ? (
          <div className="mt-4">
            <ErrorState title="Couldn't load reviews" description="Please try again." onRetry={() => void q.refetch()} />
          </div>
        ) : !q.data?.items.length ? (
          <EmptyState
            icon={<MessageSquareText />}
            title={rating ? `No ${rating}-star reviews yet` : 'No reviews yet'}
            description={rating ? 'Try another rating filter.' : 'Be the first to share your experience after your order is delivered.'}
          />
        ) : (
          <>
            <ul className={cn('divide-y divide-gray-100 transition-opacity', q.isFetching && 'opacity-60')}>
              {q.data.items.map((r) => (
                <ReviewCard key={r.id} review={r} voted={voted.has(r.id)} pending={helpful.isPending && helpful.variables === r.id} onHelpful={() => vote(r.id)} />
              ))}
            </ul>
            <Pagination className="mt-4" page={page} totalPages={q.data.totalPages} onPage={setPage} />
          </>
        )}
      </div>
    </div>
  );
}
