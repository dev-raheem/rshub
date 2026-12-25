import { Injectable } from '@nestjs/common';
import type { Paginated, ReviewInput } from '@rshub/shared';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppException } from '../../common/errors/app-exception.js';
import { DomainEvents } from '../../common/events/domain-events.js';
import { paginated, skipTake, type PageQuery } from '../../common/http/pagination.js';
import { Prisma, PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { RedisService } from '../../common/redis/redis.service.js';
import { publicProductWhere } from '../catalog/product-card.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { recomputeRatings, type RatingRecompute } from './ratings.js';
import { buildSummary, helpfulVotesKey, REVIEW_ELIGIBLE_ITEM_STATUSES, ReviewErrorCode, reviewOrderBy } from './review-rules.js';
import {
  adminReviewInclude,
  type AdminReviewView,
  myReviewInclude,
  type MyReviewView,
  type ProductReviewsPage,
  publicReviewSelect,
  type ReviewStatus,
  toAdminReview,
  toMyReview,
  toPublicReview,
} from './reviews-dto.js';
import type { AdminReviewsQuery, ProductReviewsQuery, ReviewUpdateInput } from './reviews.schemas.js';

/**
 * Product reviews: public listing with summary, verified-buyer submissions (one per product per
 * user), helpful votes, and admin moderation. Every status change that affects APPROVED reviews
 * recomputes Product and Seller ratings in the same transaction.
 */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly events: DomainEvents,
  ) {}

  // ── public ────────────────────────────────────────────────────────────────
  async listForProduct(productId: string, q: ProductReviewsQuery): Promise<ProductReviewsPage> {
    const product = await this.prisma.product.findFirst({ where: { id: productId, ...publicProductWhere }, select: { id: true } });
    if (!product) throw AppException.notFound('Product');
    const where: Prisma.ReviewWhereInput = { productId, status: 'APPROVED', ...(q.rating ? { rating: q.rating } : {}) };
    const [rows, total, groups] = await Promise.all([
      this.prisma.review.findMany({ where, select: publicReviewSelect, orderBy: reviewOrderBy(q.sort), ...skipTake(q) }),
      this.prisma.review.count({ where }),
      this.prisma.review.groupBy({ by: ['rating'], where: { productId, status: 'APPROVED' }, _count: { _all: true } }),
    ]);
    return {
      ...paginated(rows.map(toPublicReview), total, q),
      summary: buildSummary(groups.map((g) => ({ rating: g.rating, count: g._count._all }))),
    };
  }

  // ── customer ──────────────────────────────────────────────────────────────
  async create(user: AuthUser, productId: string, input: ReviewInput): Promise<MyReviewView> {
    const product = await this.prisma.product.findFirst({ where: { id: productId, deletedAt: null }, select: { id: true } });
    if (!product) throw AppException.notFound('Product');
    const existing = await this.prisma.review.findUnique({ where: { productId_userId: { productId, userId: user.id } }, select: { id: true } });
    if (existing) throw this.alreadyReviewed(existing.id);

    const item = await this.prisma.orderItem.findFirst({
      where: { productId, order: { userId: user.id }, status: { in: [...REVIEW_ELIGIBLE_ITEM_STATUSES] }, review: { is: null } },
      orderBy: [{ deliveredAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      select: { id: true },
    });
    if (!item) {
      throw AppException.forbidden('You can review this product once an order containing it has been delivered to you.', ReviewErrorCode.REVIEW_NOT_ELIGIBLE);
    }
    try {
      const created = await this.prisma.review.create({
        data: {
          productId,
          userId: user.id,
          orderItemId: item.id,
          rating: input.rating,
          title: input.title || null,
          body: input.body || null,
          images: input.images ?? [],
        },
        include: myReviewInclude,
      });
      return toMyReview(created);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const again = await this.prisma.review.findUnique({ where: { productId_userId: { productId, userId: user.id } }, select: { id: true } });
        throw this.alreadyReviewed(again?.id ?? null);
      }
      throw err;
    }
  }

  /** The author edits their review; it goes back to PENDING for re-moderation. */
  async update(user: AuthUser, id: string, input: ReviewUpdateInput): Promise<MyReviewView> {
    const { review, ratings } = await this.prisma.$transaction(async (tx) => {
      const before = await tx.review.findFirst({ where: { id, userId: user.id }, select: { id: true, status: true, productId: true } });
      if (!before) throw AppException.notFound('Review');
      const updated = await tx.review.update({
        where: { id },
        data: {
          ...(input.rating !== undefined ? { rating: input.rating } : {}),
          ...(input.title !== undefined ? { title: input.title || null } : {}),
          ...(input.body !== undefined ? { body: input.body || null } : {}),
          ...(input.images !== undefined ? { images: input.images } : {}),
          status: 'PENDING',
          rejectionReason: null,
          moderatedById: null,
          moderatedAt: null,
        },
        include: myReviewInclude,
      });
      const ratings = before.status === 'APPROVED' ? await recomputeRatings(tx, before.productId) : null;
      return { review: updated, ratings };
    });
    await this.afterRatingsChange(ratings);
    return toMyReview(review);
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const ratings = await this.prisma.$transaction(async (tx) => {
      const before = await tx.review.findFirst({ where: { id, userId: user.id }, select: { id: true, status: true, productId: true } });
      if (!before) throw AppException.notFound('Review');
      await tx.review.delete({ where: { id } });
      return before.status === 'APPROVED' ? recomputeRatings(tx, before.productId) : null;
    });
    await this.redis.del(helpfulVotesKey(id));
    await this.afterRatingsChange(ratings);
  }

  /**
   * One helpful vote per user per review. The Redis set is the idempotency guard: only the request
   * that adds the user to the set increments the counter (rolled back if the increment fails).
   */
  async markHelpful(user: AuthUser, id: string): Promise<{ helpfulCount: number; counted: boolean }> {
    const review = await this.prisma.review.findFirst({ where: { id, status: 'APPROVED' }, select: { id: true, userId: true, helpfulCount: true } });
    if (!review) throw AppException.notFound('Review');
    if (review.userId === user.id) throw AppException.badRequest('You cannot vote on your own review.', ReviewErrorCode.OWN_REVIEW);
    const key = helpfulVotesKey(id);
    const added = await this.redis.client.sadd(key, user.id);
    if (added === 0) return { helpfulCount: review.helpfulCount, counted: false };
    try {
      const updated = await this.prisma.review.update({ where: { id }, data: { helpfulCount: { increment: 1 } }, select: { helpfulCount: true } });
      return { helpfulCount: updated.helpfulCount, counted: true };
    } catch (err) {
      await this.redis.client.srem(key, user.id);
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') throw AppException.notFound('Review');
      throw err;
    }
  }

  async mine(user: AuthUser, q: PageQuery): Promise<Paginated<MyReviewView>> {
    const where: Prisma.ReviewWhereInput = { userId: user.id };
    const [rows, total] = await Promise.all([
      this.prisma.review.findMany({ where, include: myReviewInclude, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], ...skipTake(q) }),
      this.prisma.review.count({ where }),
    ]);
    return paginated(rows.map(toMyReview), total, q);
  }

  // ── admin moderation ──────────────────────────────────────────────────────
  async adminList(q: AdminReviewsQuery): Promise<Paginated<AdminReviewView>> {
    const where: Prisma.ReviewWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.productId ? { productId: q.productId } : {}),
      ...(q.userId ? { userId: q.userId } : {}),
      ...(q.rating ? { rating: q.rating } : {}),
    };
    const dir = q.sort === 'oldest' ? 'asc' : 'desc';
    const [rows, total] = await Promise.all([
      this.prisma.review.findMany({ where, include: adminReviewInclude, orderBy: [{ createdAt: dir }, { id: 'asc' }], ...skipTake(q) }),
      this.prisma.review.count({ where }),
    ]);
    const moderators = await this.moderators(rows.map((r) => r.moderatedById));
    return paginated(rows.map((r) => toAdminReview(r, moderators)), total, q);
  }

  async adminGet(id: string): Promise<AdminReviewView> {
    const row = await this.prisma.review.findUnique({ where: { id }, include: adminReviewInclude });
    if (!row) throw AppException.notFound('Review');
    return toAdminReview(row, await this.moderators([row.moderatedById]));
  }

  approve(actor: AuthUser, id: string): Promise<AdminReviewView> {
    return this.moderate(actor, id, 'APPROVED', null);
  }

  reject(actor: AuthUser, id: string, reason: string): Promise<AdminReviewView> {
    return this.moderate(actor, id, 'REJECTED', reason);
  }

  private async moderate(actor: AuthUser, id: string, status: Exclude<ReviewStatus, 'PENDING'>, reason: string | null): Promise<AdminReviewView> {
    const { row, ratings } = await this.prisma.$transaction(async (tx) => {
      const before = await tx.review.findUnique({ where: { id }, select: { id: true, status: true, productId: true, rejectionReason: true } });
      if (!before) throw AppException.notFound('Review');
      if (before.status === status) {
        throw AppException.conflict(`This review is already ${status.toLowerCase()}.`, ReviewErrorCode.REVIEW_STATUS);
      }
      // Conditional claim: a concurrent moderation of the same review makes this a no-op → 409.
      const claimed = await tx.review.updateMany({
        where: { id, status: before.status },
        data: { status, rejectionReason: reason, moderatedById: actor.id, moderatedAt: new Date() },
      });
      if (claimed.count === 0) throw AppException.conflict('This review was just moderated by someone else. Refresh and try again.', ReviewErrorCode.REVIEW_STATUS);
      const ratings = await this.recomputeIfAffected(tx, before.status, status, before.productId);
      await this.audit.record(
        {
          action: status === 'APPROVED' ? 'review.approve' : 'review.reject',
          entityType: 'Review',
          entityId: id,
          before: { status: before.status, rejectionReason: before.rejectionReason },
          after: { status, rejectionReason: reason },
        },
        tx,
      );
      const row = await tx.review.findUniqueOrThrow({ where: { id }, include: adminReviewInclude });
      return { row, ratings };
    });
    await this.afterRatingsChange(ratings);
    await this.notifications.notify(row.userId, {
      type: 'SYSTEM',
      push: false,
      title: status === 'APPROVED' ? 'Your review is live' : 'Your review was not published',
      body:
        status === 'APPROVED'
          ? `Thanks! Your review of "${row.product.title}" is now visible to other shoppers.`
          : `Your review of "${row.product.title}" was not published. Reason: ${reason}. You can edit it and submit again.`,
      data: { reviewId: id, productId: row.productId, url: '/account/reviews' },
    });
    return toAdminReview(row, await this.moderators([row.moderatedById]));
  }

  /** Ratings change only when a review enters or leaves APPROVED. */
  private recomputeIfAffected(tx: Tx, from: ReviewStatus, to: ReviewStatus, productId: string): Promise<RatingRecompute | null> {
    return from === 'APPROVED' || to === 'APPROVED' ? recomputeRatings(tx, productId) : Promise.resolve(null);
  }

  /** After commit: let catalog/search/CMS caches refresh the product's rating. */
  private async afterRatingsChange(r: RatingRecompute | null): Promise<void> {
    if (r) await this.events.emit('product.changed', { productId: r.productId, sellerId: r.sellerId, change: 'updated' });
  }

  private async moderators(ids: (string | null)[]): Promise<Map<string, { id: string; name: string }>> {
    const unique = [...new Set(ids.filter((x): x is string => !!x))];
    if (unique.length === 0) return new Map();
    const users = await this.prisma.user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
    return new Map(users.map((u) => [u.id, u]));
  }

  private alreadyReviewed(reviewId: string | null): AppException {
    return AppException.conflict('You have already reviewed this product. You can edit your existing review instead.', ReviewErrorCode.REVIEW_EXISTS, {
      reviewId,
    });
  }
}
