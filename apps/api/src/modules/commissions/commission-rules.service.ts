import { Injectable } from '@nestjs/common';
import type { Paginated } from '@rshub/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppException } from '../../common/errors/app-exception.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { Prisma, PrismaService } from '../../common/prisma/prisma.service.js';
import type { CommissionRuleView } from './commission-dto.js';
import type { CommissionRuleListQuery, CreateCommissionRuleInput, UpdateCommissionRuleInput } from './commission-schemas.js';

export const COMMISSION_RULE_EXISTS = 'COMMISSION_RULE_EXISTS';

const ruleInclude = {
  category: { select: { name: true } },
  seller: { select: { storeName: true } },
} satisfies Prisma.CommissionRuleInclude;

type RuleRow = Prisma.CommissionRuleGetPayload<{ include: typeof ruleInclude }>;

function toView(r: RuleRow): CommissionRuleView {
  return {
    id: r.id,
    scope: r.scope,
    categoryId: r.categoryId,
    categoryName: r.category?.name ?? null,
    sellerId: r.sellerId,
    sellerName: r.seller?.storeName ?? null,
    rateBps: r.rateBps,
    fixedFeePaise: r.fixedFeePaise,
    isActive: r.isActive,
    note: r.note,
    createdById: r.createdById,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function snapshot(r: RuleRow | { scope: string; categoryId: string | null; sellerId: string | null; rateBps: number; fixedFeePaise: number; isActive: boolean; note: string | null }) {
  return { scope: r.scope, categoryId: r.categoryId, sellerId: r.sellerId, rateBps: r.rateBps, fixedFeePaise: r.fixedFeePaise, isActive: r.isActive, note: r.note };
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

function duplicateRule(): AppException {
  return AppException.conflict(
    'An active commission rule already exists for this scope, seller and category. Edit or deactivate it instead.',
    COMMISSION_RULE_EXISTS,
  );
}

/**
 * Admin CRUD for commission rules. Rules only affect FUTURE orders: CommissionSnapshotService
 * snapshots the resolved rate onto each Commission row when an order is confirmed, so editing or
 * deactivating a rule never touches existing Commission rows.
 */
@Injectable()
export class CommissionRulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(q: CommissionRuleListQuery): Promise<Paginated<CommissionRuleView>> {
    const where: Prisma.CommissionRuleWhereInput = {
      ...(q.scope ? { scope: q.scope } : {}),
      ...(q.sellerId ? { sellerId: q.sellerId } : {}),
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      ...(q.isActive !== undefined ? { isActive: q.isActive } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.commissionRule.findMany({
        where,
        include: ruleInclude,
        orderBy: [{ isActive: 'desc' }, { scope: 'asc' }, { createdAt: 'desc' }],
        ...skipTake(q),
      }),
      this.prisma.commissionRule.count({ where }),
    ]);
    return paginated(rows.map(toView), total, q);
  }

  async get(id: string): Promise<CommissionRuleView> {
    const row = await this.prisma.commissionRule.findUnique({ where: { id }, include: ruleInclude });
    if (!row) throw AppException.notFound('Commission rule');
    return toView(row);
  }

  async create(actorId: string, input: CreateCommissionRuleInput): Promise<CommissionRuleView> {
    const categoryId = input.categoryId ?? null;
    const sellerId = input.sellerId ?? null;
    if (categoryId && !(await this.prisma.category.count({ where: { id: categoryId } }))) throw AppException.notFound('Category');
    if (sellerId && !(await this.prisma.seller.count({ where: { id: sellerId } }))) throw AppException.notFound('Seller');
    const clash = await this.prisma.commissionRule.count({ where: { scope: input.scope, categoryId, sellerId, isActive: true } });
    if (clash) throw duplicateRule();
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.commissionRule.create({
          data: {
            scope: input.scope,
            categoryId,
            sellerId,
            rateBps: input.rateBps,
            fixedFeePaise: input.fixedFeePaise,
            note: input.note ?? null,
            createdById: actorId,
            isActive: true,
          },
          include: ruleInclude,
        });
        await this.audit.record(
          { action: 'commission_rule.create', entityType: 'CommissionRule', entityId: created.id, after: snapshot(created), actorId },
          tx,
        );
        return created;
      });
      return toView(row);
    } catch (err) {
      // the partial unique index "CommissionRule_active_unique" is the real guard against races
      if (isUniqueViolation(err)) throw duplicateRule();
      throw err;
    }
  }

  async update(actorId: string, id: string, input: UpdateCommissionRuleInput): Promise<CommissionRuleView> {
    const existing = await this.prisma.commissionRule.findUnique({ where: { id }, include: ruleInclude });
    if (!existing) throw AppException.notFound('Commission rule');
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.commissionRule.update({
          where: { id },
          data: {
            ...(input.rateBps !== undefined ? { rateBps: input.rateBps } : {}),
            ...(input.fixedFeePaise !== undefined ? { fixedFeePaise: input.fixedFeePaise } : {}),
            ...(input.note !== undefined ? { note: input.note } : {}),
            ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          },
          include: ruleInclude,
        });
        await this.audit.record(
          { action: 'commission_rule.update', entityType: 'CommissionRule', entityId: id, before: snapshot(existing), after: snapshot(updated), actorId },
          tx,
        );
        return updated;
      });
      return toView(row);
    } catch (err) {
      if (isUniqueViolation(err)) throw duplicateRule();
      throw err;
    }
  }

  /** DELETE = deactivate (history is kept; existing Commission rows reference the rule id). */
  async deactivate(actorId: string, id: string): Promise<CommissionRuleView> {
    const existing = await this.prisma.commissionRule.findUnique({ where: { id }, include: ruleInclude });
    if (!existing) throw AppException.notFound('Commission rule');
    if (!existing.isActive) return toView(existing);
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.commissionRule.update({ where: { id }, data: { isActive: false }, include: ruleInclude });
      await this.audit.record(
        { action: 'commission_rule.deactivate', entityType: 'CommissionRule', entityId: id, before: snapshot(existing), after: snapshot(updated), actorId },
        tx,
      );
      return updated;
    });
    return toView(row);
  }
}
