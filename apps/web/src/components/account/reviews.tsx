'use client';

import type { Review } from '@rshub/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { MessageSquareText, ShieldCheck, ThumbsUp } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';
import { Stars } from '@/components/ui/rating';
import { Skeleton } from '@/components/ui/skeleton';
import { SmartImage } from '@/components/ui/smart-image';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { friendlyError, normalizeList } from './errors';
import { PageHeader } from './kit/page-header';
import { ak } from './query-keys';

/** GET /me/reviews row (MyReviewView in the reviews module). */
export interface MyReview extends Review {
  productId: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectionReason: string | null;
  updatedAt: string;
  product: { id: string; slug: string; title: string; imageUrl: string | null };
}

const STATUS: Record<MyReview['status'], { label: string; tone: BadgeTone }> = {
  PENDING: { label: 'Under review', tone: 'warning' },
  APPROVED: { label: 'Published', tone: 'success' },
  REJECTED: { label: 'Not published', tone: 'danger' },
};

export function MyReviewsView() {
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ak.myReviews(page),
    queryFn: () => api<unknown>('/me/reviews', { query: { page, pageSize: 10 } }).then((r) => normalizeList<MyReview>(r, 10)),
    placeholderData: keepPreviousData,
  });

  return (
    <div>
      <PageHeader title="My reviews" description="Ratings and reviews you’ve shared. New reviews are checked before they go live." />
      {q.isPending ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Card key={i} className="flex gap-4 p-4">
              <Skeleton className="size-20 rounded-xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-3 w-full" />
              </div>
            </Card>
          ))}
        </div>
      ) : q.isError ? (
        <ErrorState title="We couldn’t load your reviews" description={friendlyError(q.error)} onRetry={() => void q.refetch()} />
      ) : q.data.items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<MessageSquareText />}
            title="No reviews yet"
            description="Once your orders are delivered, you can rate them from the order page to help other shoppers."
            action={
              <Button asChild variant="secondary">
                <Link href="/account/orders">Go to my orders</Link>
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <ul className="space-y-3">
            {q.data.items.map((r) => {
              const s = STATUS[r.status] ?? STATUS.PENDING;
              return (
                <li key={r.id}>
                  <Card className="flex gap-4 p-4 sm:p-5">
                    <Link href={`/p/${r.product.slug}`} className="relative size-16 shrink-0 overflow-hidden rounded-xl border border-gray-100 bg-gray-50 sm:size-20">
                      <SmartImage src={r.product.imageUrl} alt={r.product.title} fill sizes="80px" className="object-contain p-1" />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <Link href={`/p/${r.product.slug}`} className="line-clamp-2 text-sm font-semibold text-navy-900 hover:text-brand-700">
                          {r.product.title}
                        </Link>
                        <Badge tone={s.tone}>{s.label}</Badge>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                        <Stars value={r.rating} size={14} />
                        <span>{formatDate(r.createdAt)}</span>
                        {r.verifiedPurchase && (
                          <span className="inline-flex items-center gap-1 text-green-700">
                            <ShieldCheck className="size-3.5" aria-hidden /> Verified purchase
                          </span>
                        )}
                        {r.helpfulCount > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <ThumbsUp className="size-3.5" aria-hidden /> {r.helpfulCount} found helpful
                          </span>
                        )}
                      </div>
                      {r.title && <p className="mt-2 text-sm font-bold text-navy-900">{r.title}</p>}
                      {r.body && <p className="mt-1 text-sm whitespace-pre-line text-gray-600">{r.body}</p>}
                      {r.images.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {r.images.map((src) => (
                            <span key={src} className="relative size-14 overflow-hidden rounded-lg border border-gray-100 bg-gray-50">
                              <SmartImage src={src} alt="Review photo" fill sizes="56px" className="object-cover" />
                            </span>
                          ))}
                        </div>
                      )}
                      {r.status === 'REJECTED' && r.rejectionReason && (
                        <p className="mt-3 rounded-lg bg-danger-50 px-3 py-2 text-xs text-red-800">Reason: {r.rejectionReason}</p>
                      )}
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
          <Pagination className="mt-6" page={q.data.page} totalPages={q.data.totalPages} onPage={setPage} />
        </>
      )}
    </div>
  );
}
