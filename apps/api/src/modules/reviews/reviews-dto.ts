import type { Paginated, Review, ReviewSummary } from '@rshub/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { reviewAuthorName } from './review-rules.js';

export type ReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

/** GET /products/:productId/reviews */
export interface ProductReviewsPage extends Paginated<Review> {
  /** computed from APPROVED reviews only (ignores the `rating` filter) */
  summary: ReviewSummary;
}

/** The author's own review (POST/PATCH /reviews…, GET /me/reviews). */
export interface MyReviewView extends Review {
  productId: string;
  status: ReviewStatus;
  /** moderator's reason when REJECTED */
  rejectionReason: string | null;
  updatedAt: string;
  product: { id: string; slug: string; title: string; imageUrl: string | null };
}

/** Moderation queue row (GET /admin/reviews…). */
export interface AdminReviewView {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  images: string[];
  status: ReviewStatus;
  rejectionReason: string | null;
  helpfulCount: number;
  verifiedPurchase: boolean;
  orderItemId: string | null;
  createdAt: string;
  updatedAt: string;
  moderatedAt: string | null;
  moderatedBy: { id: string; name: string } | null;
  product: { id: string; slug: string; title: string; sellerId: string; storeName: string };
  user: { id: string; name: string; email: string | null; status: string };
}

export const publicReviewSelect = {
  id: true,
  rating: true,
  title: true,
  body: true,
  images: true,
  orderItemId: true,
  helpfulCount: true,
  createdAt: true,
  user: { select: { name: true, status: true } },
} satisfies Prisma.ReviewSelect;

export const myReviewInclude = {
  user: { select: { name: true, status: true } },
  product: {
    select: { id: true, slug: true, title: true, sellerId: true, images: { orderBy: { position: 'asc' }, take: 1, select: { url: true } } },
  },
} satisfies Prisma.ReviewInclude;

export const adminReviewInclude = {
  user: { select: { id: true, name: true, email: true, status: true } },
  product: { select: { id: true, slug: true, title: true, sellerId: true, seller: { select: { storeName: true } } } },
} satisfies Prisma.ReviewInclude;

type PublicRow = Prisma.ReviewGetPayload<{ select: typeof publicReviewSelect }>;
type MyRow = Prisma.ReviewGetPayload<{ include: typeof myReviewInclude }>;
type AdminRow = Prisma.ReviewGetPayload<{ include: typeof adminReviewInclude }>;

export function toPublicReview(r: PublicRow): Review {
  return {
    id: r.id,
    rating: r.rating,
    title: r.title,
    body: r.body,
    images: r.images,
    author: reviewAuthorName(r.user.name, r.user.status),
    verifiedPurchase: !!r.orderItemId,
    helpfulCount: r.helpfulCount,
    createdAt: r.createdAt.toISOString(),
  };
}

export function toMyReview(r: MyRow): MyReviewView {
  return {
    ...toPublicReview(r),
    productId: r.productId,
    status: r.status,
    rejectionReason: r.rejectionReason,
    updatedAt: r.updatedAt.toISOString(),
    product: { id: r.product.id, slug: r.product.slug, title: r.product.title, imageUrl: r.product.images[0]?.url ?? null },
  };
}

export function toAdminReview(r: AdminRow, moderators: Map<string, { id: string; name: string }>): AdminReviewView {
  return {
    id: r.id,
    rating: r.rating,
    title: r.title,
    body: r.body,
    images: r.images,
    status: r.status,
    rejectionReason: r.rejectionReason,
    helpfulCount: r.helpfulCount,
    verifiedPurchase: !!r.orderItemId,
    orderItemId: r.orderItemId,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    moderatedAt: r.moderatedAt?.toISOString() ?? null,
    moderatedBy: r.moderatedById ? (moderators.get(r.moderatedById) ?? { id: r.moderatedById, name: 'Former staff member' }) : null,
    product: { id: r.product.id, slug: r.product.slug, title: r.product.title, sellerId: r.product.sellerId, storeName: r.product.seller.storeName },
    user: { id: r.user.id, name: r.user.name, email: r.user.email, status: r.user.status },
  };
}
