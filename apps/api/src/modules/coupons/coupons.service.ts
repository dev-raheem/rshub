import { Injectable } from '@nestjs/common';
import {
  couponUpsertSchema,
  type CouponType,
  type CouponUpsertInput,
  type Paginated,
} from '@rshub/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { Prisma, PrismaService } from '../../common/prisma/prisma.service.js';
import { RedisService } from '../../common/redis/redis.service.js';
import {
  couponAuditSnapshot,
  couponInclude,
  toAvailableCoupon,
  toCouponView,
  type AdminCouponDetail,
  type AvailableCoupon,
  type CouponRow,
  type CouponView,
  type SellerCouponDetail,
} from './coupon-dto.js';
import { couponStatusWhere } from './coupon-rules.js';
import { CouponErrorCode } from './coupons.errors.js';
import type {
  AdminCouponListQuery,
  CouponPatchInput,
  SellerCouponListQuery,
} from './coupons.schemas.js';

export const AVAILABLE_COUPONS_CACHE_KEY = 'coupons:available';
const AVAILABLE_COUPONS_TTL_SECONDS = 60;
const AVAILABLE_COUPONS_MAX = 50;
const RECENT_REDEMPTIONS = 20;

/** Who is acting: admins manage every coupon; sellers only their own (sellerId forced). */
export interface CouponActor {
  actorId: string;
  /** set for seller-panel calls: every read/write is scoped to this seller */
  sellerId?: string;
}

interface CouponWriteData {
  code: string;
  description: string | null;
  type: CouponType;
  value: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  startsAt: Date | null;
  endsAt: Date | null;
  usageLimit: number | null;
  usagePerUser: number;
  firstOrderOnly: boolean;
  categoryIds: string[];
  sellerId: string | null;
  isActive: boolean;
}

type Issue = { path: readonly PropertyKey[]; message: string };

/** Same error shape as the global validation pipe (400 VALIDATION_FAILED with per-field details). */
function validationError(issues: readonly Issue[]): AppException {
  const details = issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message }));
  const first = details[0];
  return AppException.badRequest(
    first ? (first.path ? `${first.path}: ${first.message}` : first.message) : 'Invalid request',
    ErrorCode.VALIDATION_FAILED,
    details,
  );
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

const codeTaken = () =>
  AppException.conflict(
    'A coupon with this code already exists.',
    CouponErrorCode.COUPON_CODE_TAKEN,
  );

/** Stored row → couponUpsertSchema input, used to validate PATCH merges with the full schema. */
function toUpsertInput(c: CouponRow): Record<string, unknown> {
  return {
    code: c.code,
    description: c.description ?? undefined,
    type: c.type,
    value: c.value,
    maxDiscountPaise: c.maxDiscountPaise,
    minOrderPaise: c.minOrderPaise,
    startsAt: c.startsAt,
    endsAt: c.endsAt,
    usageLimit: c.usageLimit,
    usagePerUser: c.usagePerUser,
    firstOrderOnly: c.firstOrderOnly,
    categoryIds: c.categoryIds,
    sellerId: c.sellerId,
    isActive: c.isActive,
  };
}

/**
 * Coupon catalogue management (admin + seller-funded) and the public offers list.
 * Redemption at order placement belongs to the orders workstream (it increments usedCount and
 * writes CouponRedemption); this service only reads those.
 */
@Injectable()
export class CouponsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
  ) {}

  private scopeWhere(actor: Pick<CouponActor, 'sellerId'>): Prisma.CouponWhereInput {
    return actor.sellerId ? { sellerId: actor.sellerId } : {};
  }

  private async invalidateAvailable(): Promise<void> {
    await this.redis.del(AVAILABLE_COUPONS_CACHE_KEY);
  }

  // ── public ───────────────────────────────────────────────────────────────

  /** Active, currently valid, platform-wide (not seller-scoped), not exhausted coupons. Cached for 60s. */
  async available(): Promise<AvailableCoupon[]> {
    const list = await this.redis.remember<AvailableCoupon[]>(
      AVAILABLE_COUPONS_CACHE_KEY,
      AVAILABLE_COUPONS_TTL_SECONDS,
      async () => {
        const rows = await this.prisma.coupon.findMany({
          where: {
            AND: [
              { sellerId: null },
              couponStatusWhere('active', new Date(), this.prisma.coupon.fields.usageLimit),
            ],
          },
          orderBy: [{ endsAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
          take: AVAILABLE_COUPONS_MAX,
        });
        return rows.map(toAvailableCoupon);
      },
    );
    // a cached entry may have expired since it was cached
    const now = Date.now();
    return list.filter((c) => !c.endsAt || new Date(c.endsAt).getTime() >= now);
  }

  // ── reads ────────────────────────────────────────────────────────────────

  async list(
    q: AdminCouponListQuery | SellerCouponListQuery,
    actor: Pick<CouponActor, 'sellerId'>,
  ): Promise<Paginated<CouponView>> {
    const now = new Date();
    const and: Prisma.CouponWhereInput[] = [this.scopeWhere(actor)];
    if (q.search) {
      and.push({
        OR: [
          { code: { contains: q.search.toUpperCase() } },
          { description: { contains: q.search, mode: 'insensitive' } },
        ],
      });
    }
    if (q.status) and.push(couponStatusWhere(q.status, now, this.prisma.coupon.fields.usageLimit));
    if (!actor.sellerId) {
      // admin-only filters (the seller query schema strips these keys)
      const aq = q as AdminCouponListQuery;
      if (aq.scope === 'platform') and.push({ sellerId: null });
      else if (aq.scope === 'seller') and.push({ sellerId: { not: null } });
      if (aq.sellerId) and.push({ sellerId: aq.sellerId });
    }
    const where: Prisma.CouponWhereInput = { AND: and };
    const [rows, total] = await Promise.all([
      this.prisma.coupon.findMany({
        where,
        include: couponInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...skipTake(q),
      }),
      this.prisma.coupon.count({ where }),
    ]);
    return paginated(
      rows.map((r) => toCouponView(r, now)),
      total,
      q,
    );
  }

  private async findScoped(id: string, actor: Pick<CouponActor, 'sellerId'>): Promise<CouponRow> {
    const row = await this.prisma.coupon.findFirst({
      where: { id, ...this.scopeWhere(actor) },
      include: couponInclude,
    });
    if (!row) throw AppException.notFound('Coupon');
    return row;
  }

  private async totalDiscount(couponId: string): Promise<number> {
    const agg = await this.prisma.couponRedemption.aggregate({
      where: { couponId },
      _sum: { discountPaise: true },
    });
    return agg._sum.discountPaise ?? 0;
  }

  async sellerDetail(id: string, sellerId: string): Promise<SellerCouponDetail> {
    const row = await this.findScoped(id, { sellerId });
    return { ...toCouponView(row), totalDiscountPaise: await this.totalDiscount(row.id) };
  }

  async adminDetail(id: string): Promise<AdminCouponDetail> {
    const row = await this.findScoped(id, {});
    const [totalDiscountPaise, redemptions] = await Promise.all([
      this.totalDiscount(row.id),
      this.prisma.couponRedemption.findMany({
        where: { couponId: row.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: RECENT_REDEMPTIONS,
        include: {
          order: { select: { orderNumber: true } },
          user: { select: { id: true, name: true, email: true } },
        },
      }),
    ]);
    return {
      ...toCouponView(row),
      totalDiscountPaise,
      recentRedemptions: redemptions.map((r) => ({
        id: r.id,
        orderId: r.orderId,
        orderNumber: r.order.orderNumber,
        user: { id: r.user.id, name: r.user.name, email: r.user.email },
        discountPaise: r.discountPaise,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  // ── writes ───────────────────────────────────────────────────────────────

  /** Business rules beyond the shared schema + referential checks. Returns the row to persist. */
  private async prepare(input: CouponUpsertInput, actor: CouponActor): Promise<CouponWriteData> {
    if (actor.sellerId && input.type === 'FREE_SHIPPING') {
      throw validationError([
        { path: ['type'], message: 'Seller coupons can be a percentage or flat discount only.' },
      ]);
    }
    if (input.type === 'FLAT' && input.value < 1) {
      throw validationError([
        { path: ['value'], message: 'Enter the flat discount amount in paise (at least 1).' },
      ]);
    }
    const sellerId = actor.sellerId ?? input.sellerId ?? null;
    if (!actor.sellerId && sellerId) {
      const seller = await this.prisma.seller.findUnique({
        where: { id: sellerId },
        select: { id: true },
      });
      if (!seller) throw AppException.notFound('Seller');
    }
    const categoryIds = [...new Set(input.categoryIds)];
    if (categoryIds.length > 0) {
      const found = await this.prisma.category.findMany({
        where: { id: { in: categoryIds } },
        select: { id: true },
      });
      if (found.length !== categoryIds.length) {
        throw validationError([
          { path: ['categoryIds'], message: 'One or more selected categories do not exist.' },
        ]);
      }
    }
    const freeShipping = input.type === 'FREE_SHIPPING';
    return {
      code: input.code,
      description: input.description?.trim() || null,
      type: input.type,
      value: freeShipping ? 0 : input.value,
      maxDiscountPaise: freeShipping ? null : (input.maxDiscountPaise ?? null),
      minOrderPaise: input.minOrderPaise,
      startsAt: input.startsAt ?? null,
      endsAt: input.endsAt ?? null,
      usageLimit: input.usageLimit ?? null,
      usagePerUser: input.usagePerUser,
      firstOrderOnly: input.firstOrderOnly,
      categoryIds,
      sellerId,
      isActive: input.isActive,
    };
  }

  async create(input: CouponUpsertInput, actor: CouponActor): Promise<CouponView> {
    const data = await this.prepare(input, actor);
    if (await this.prisma.coupon.findUnique({ where: { code: data.code }, select: { id: true } }))
      throw codeTaken();
    let created: CouponRow;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const row = await tx.coupon.create({
          data: { ...data, createdById: actor.actorId },
          include: couponInclude,
        });
        await this.audit.record(
          {
            action: 'coupon.create',
            entityType: 'Coupon',
            entityId: row.id,
            after: couponAuditSnapshot(row),
            actorId: actor.actorId,
          },
          tx,
        );
        return row;
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw codeTaken();
      throw err;
    }
    await this.invalidateAvailable();
    return toCouponView(created);
  }

  /**
   * Partial update. The merged coupon is re-validated with the full couponUpsertSchema. The code is
   * immutable once the coupon has been redeemed (409 COUPON_CODE_LOCKED) — enforced atomically.
   */
  async update(id: string, patch: CouponPatchInput, actor: CouponActor): Promise<CouponView> {
    const existing = await this.findScoped(id, actor);
    const merged: Record<string, unknown> = { ...toUpsertInput(existing) };
    for (const [k, v] of Object.entries(patch)) if (v !== undefined) merged[k] = v;
    if (actor.sellerId) merged.sellerId = actor.sellerId;
    const parsed = couponUpsertSchema.safeParse(merged);
    if (!parsed.success) throw validationError(parsed.error.issues);
    const data = await this.prepare(parsed.data, actor);

    const codeChanged = data.code !== existing.code;
    const lockedError = () =>
      AppException.conflict(
        'The code of a coupon that has already been used cannot be changed.',
        CouponErrorCode.COUPON_CODE_LOCKED,
      );
    if (codeChanged && (existing.usedCount > 0 || existing._count.redemptions > 0))
      throw lockedError();
    // nothing to change (empty or same-value PATCH): no write, no audit entry
    if (JSON.stringify(couponAuditSnapshot(existing)) === JSON.stringify(couponAuditSnapshot(data)))
      return toCouponView(existing);

    let updated: CouponRow;
    try {
      updated = await this.prisma.$transaction(async (tx) => {
        if (
          codeChanged &&
          (await tx.coupon.findUnique({ where: { code: data.code }, select: { id: true } }))
        )
          throw codeTaken();
        const res = await tx.coupon.updateMany({
          where: {
            id,
            ...this.scopeWhere(actor),
            ...(codeChanged ? { usedCount: 0, redemptions: { none: {} } } : {}),
          },
          data,
        });
        if (res.count === 0) throw codeChanged ? lockedError() : AppException.notFound('Coupon');
        const row = await tx.coupon.findUniqueOrThrow({ where: { id }, include: couponInclude });
        await this.audit.record(
          {
            action: 'coupon.update',
            entityType: 'Coupon',
            entityId: id,
            before: couponAuditSnapshot(existing),
            after: couponAuditSnapshot(row),
            actorId: actor.actorId,
          },
          tx,
        );
        return row;
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw codeTaken();
      throw err;
    }
    await this.invalidateAvailable();
    return toCouponView(updated);
  }

  /** Idempotent: deactivating an inactive coupon returns it unchanged (and writes no audit entry). */
  async deactivate(id: string, actor: CouponActor): Promise<CouponView> {
    const existing = await this.findScoped(id, actor);
    if (!existing.isActive) return toCouponView(existing);
    const updated = await this.prisma.$transaction(async (tx) => {
      // conditional write: of several concurrent requests only one flips the flag and audits it
      const res = await tx.coupon.updateMany({
        where: { id, isActive: true, ...this.scopeWhere(actor) },
        data: { isActive: false },
      });
      if (res.count === 0) return null;
      const row = await tx.coupon.findUniqueOrThrow({ where: { id }, include: couponInclude });
      await this.audit.record(
        {
          action: 'coupon.deactivate',
          entityType: 'Coupon',
          entityId: id,
          before: { isActive: true },
          after: { isActive: false },
          actorId: actor.actorId,
        },
        tx,
      );
      return row;
    });
    if (!updated) return toCouponView(await this.findScoped(id, actor));
    await this.invalidateAvailable();
    return toCouponView(updated);
  }
}
