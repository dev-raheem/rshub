import { Injectable, Logger } from '@nestjs/common';
import type { Paginated } from '@rshub/shared';
import type { AuthUser } from '../../../common/auth/auth-context.js';
import { AuditService } from '../../../common/audit/audit.service.js';
import { AppException } from '../../../common/errors/app-exception.js';
import { DomainEvents } from '../../../common/events/domain-events.js';
import { paginated, skipTake } from '../../../common/http/pagination.js';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import type { AiActionStatus, AiPendingAction } from '../../../generated/prisma/client.js';
import { InventoryService } from '../../inventory/inventory.service.js';
import { AiErrorCode, PENDING_ACTION_TTL_MS } from '../ai.constants.js';
import type { AiPendingActionView } from '../ai.dto.js';
import { ToolError } from '../agent/agent-tool.js';
import {
  ACTION_PERMISSION,
  type AiActionType,
  adjustStockParams,
  type CouponActionPayload,
  productActionParams,
  type ProductActionPayload,
  type ProposeActionInput,
  type StockActionPayload,
  toggleCouponParams,
} from './action-schemas.js';
import { describeIssues } from '../agent/agent-tool.js';

interface ExecutionOutcome {
  result: Record<string, unknown>;
  after?: () => Promise<void>;
}

/**
 * Human-in-the-loop for the admin assistant. The model can only PROPOSE a sensitive change
 * (propose_action → AiPendingAction, 15-minute expiry). Nothing executes until the owning admin
 * confirms through the REST endpoint, while PENDING and unexpired, and only if they also hold the
 * underlying permission. Every decision is audit-logged.
 */
@Injectable()
export class AdminActionsService {
  private readonly logger = new Logger(AdminActionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
    private readonly events: DomainEvents,
  ) {}

  // ── proposal (called by the propose_action tool) ─────────────────────────
  async propose(admin: AuthUser, conversationId: string, input: ProposeActionInput): Promise<{ action: AiPendingAction; warning: string | null }> {
    const { payload, summary } = await this.resolveProposal(input);
    const action = await this.prisma.aiPendingAction.create({
      data: {
        conversationId,
        userId: admin.id,
        actionType: input.actionType,
        payload: payload as never,
        summary,
        expiresAt: new Date(Date.now() + PENDING_ACTION_TTL_MS),
      },
    });
    await this.audit.record({
      action: 'ai_action.propose',
      entityType: 'AiPendingAction',
      entityId: action.id,
      after: { actionType: input.actionType, summary, payload },
      actorId: admin.id,
    });
    const perm = ACTION_PERMISSION[input.actionType];
    const warning = admin.permissions.includes(perm) ? null : `You don't currently hold the "${perm}" permission, so confirmation will be refused.`;
    return { action, warning };
  }

  private parse<T>(schema: { safeParse(v: unknown): { success: true; data: T } | { success: false; error: import('zod').ZodError } }, params: unknown): T {
    const r = schema.safeParse(params);
    if (!r.success) throw new ToolError(`Invalid params: ${describeIssues(r.error)}`);
    return r.data;
  }

  private async resolveProposal(input: ProposeActionInput): Promise<{ payload: ProductActionPayload | CouponActionPayload | StockActionPayload; summary: string }> {
    switch (input.actionType) {
      case 'DEACTIVATE_PRODUCT':
      case 'ACTIVATE_PRODUCT': {
        const p = this.parse(productActionParams, input.params);
        const product = await this.prisma.product.findFirst({
          where: { deletedAt: null, ...(p.productId ? { id: p.productId } : { slug: p.productSlug }) },
          select: { id: true, slug: true, title: true, status: true, sellerId: true },
        });
        if (!product) throw new ToolError(`No product found for ${p.productSlug ?? p.productId}.`);
        if (input.actionType === 'DEACTIVATE_PRODUCT' && product.status !== 'ACTIVE') {
          throw new ToolError(`Product "${product.title}" is not active (status ${product.status}); nothing to deactivate.`);
        }
        if (input.actionType === 'ACTIVATE_PRODUCT' && product.status !== 'ARCHIVED') {
          throw new ToolError(
            `Only archived products can be reactivated here. "${product.title}" is ${product.status}; listings awaiting review or rejected go through moderation.`,
          );
        }
        const toStatus = input.actionType === 'DEACTIVATE_PRODUCT' ? 'ARCHIVED' : 'ACTIVE';
        return {
          payload: { productId: product.id, slug: product.slug, title: product.title, sellerId: product.sellerId, fromStatus: product.status, toStatus, modelSummary: input.summary },
          summary:
            toStatus === 'ARCHIVED'
              ? `Deactivate (archive) product "${product.title}" (${product.slug}). It will be hidden from the store.`
              : `Reactivate archived product "${product.title}" (${product.slug}). It will be visible in the store again.`,
        };
      }
      case 'TOGGLE_COUPON': {
        const p = this.parse(toggleCouponParams, input.params);
        const coupon = await this.prisma.coupon.findUnique({ where: { code: p.code }, select: { id: true, code: true, isActive: true } });
        if (!coupon) throw new ToolError(`No coupon with code ${p.code}.`);
        if (coupon.isActive === p.isActive) throw new ToolError(`Coupon ${coupon.code} is already ${coupon.isActive ? 'active' : 'inactive'}.`);
        return {
          payload: { couponId: coupon.id, code: coupon.code, fromActive: coupon.isActive, toActive: p.isActive, modelSummary: input.summary },
          summary: `${p.isActive ? 'Enable' : 'Disable'} coupon ${coupon.code}.`,
        };
      }
      case 'ADJUST_STOCK': {
        const p = this.parse(adjustStockParams, input.params);
        const variant = await this.prisma.productVariant.findUnique({
          where: { sku: p.sku },
          select: { id: true, sku: true, product: { select: { id: true, title: true, sellerId: true, deletedAt: true } }, inventory: { select: { stock: true } } },
        });
        if (!variant || variant.product.deletedAt) throw new ToolError(`No product variant with SKU ${p.sku}.`);
        const current = variant.inventory?.stock ?? 0;
        const projected = p.mode === 'set' ? p.value : current + p.value;
        if (projected < 0) throw new ToolError(`Stock can't go below zero (current ${current}, change ${p.value}).`);
        return {
          payload: {
            variantId: variant.id, sku: variant.sku, productId: variant.product.id, productTitle: variant.product.title, sellerId: variant.product.sellerId,
            mode: p.mode, value: p.value, stockAtProposal: current, projectedStock: projected, note: p.note ?? null, modelSummary: input.summary,
          },
          summary:
            p.mode === 'set'
              ? `Set stock of SKU ${variant.sku} ("${variant.product.title}") to ${p.value} (currently ${current}).`
              : `${p.value > 0 ? 'Increase' : 'Decrease'} stock of SKU ${variant.sku} ("${variant.product.title}") by ${Math.abs(p.value)} (from ${current} to ${projected}).`,
        };
      }
    }
  }

  // ── decisions (REST) ─────────────────────────────────────────────────────
  private async loadOwned(admin: AuthUser, id: string): Promise<AiPendingAction> {
    const action = await this.prisma.aiPendingAction.findFirst({ where: { id, userId: admin.id } });
    if (!action) throw AppException.notFound('Pending action');
    return action;
  }

  private async assertDecidable(action: AiPendingAction): Promise<void> {
    if (action.status !== 'PENDING') {
      throw AppException.conflict(`This action is already ${action.status.toLowerCase()}.`, AiErrorCode.AI_ACTION_NOT_PENDING, { status: action.status });
    }
    if (action.expiresAt.getTime() <= Date.now()) {
      await this.prisma.aiPendingAction.updateMany({ where: { id: action.id, status: 'PENDING' }, data: { status: 'EXPIRED' } });
      throw AppException.conflict('This action expired. Ask the assistant to propose it again.', AiErrorCode.AI_ACTION_EXPIRED);
    }
  }

  async confirm(admin: AuthUser, id: string): Promise<AiPendingActionView> {
    const action = await this.loadOwned(admin, id);
    await this.assertDecidable(action);
    const actionType = action.actionType as AiActionType;
    const required = ACTION_PERMISSION[actionType];
    if (!required) throw AppException.badRequest('Unknown action type.');
    if (!admin.permissions.includes(required)) {
      throw AppException.forbidden(`Confirming this action requires the "${required}" permission.`);
    }
    // atomic claim: only one confirmation can ever win
    const now = new Date();
    const claimed = await this.prisma.aiPendingAction.updateMany({
      where: { id, userId: admin.id, status: 'PENDING', expiresAt: { gt: now } },
      data: { status: 'CONFIRMED', decidedAt: now },
    });
    if (claimed.count === 0) {
      const fresh = await this.loadOwned(admin, id);
      await this.assertDecidable(fresh);
      throw AppException.conflict('This action can no longer be confirmed.', AiErrorCode.AI_ACTION_NOT_PENDING);
    }

    let outcome: ExecutionOutcome;
    try {
      outcome = await this.execute(admin, action);
    } catch (err) {
      const message = err instanceof AppException || err instanceof ToolError ? err.message : 'The change could not be applied.';
      if (!(err instanceof AppException) && !(err instanceof ToolError)) this.logger.error(`AI action ${id} failed: ${(err as Error).message}`, (err as Error).stack);
      const failed = await this.prisma.aiPendingAction.update({ where: { id }, data: { status: 'FAILED', result: { ok: false, error: message } } });
      await this.audit.record({ action: 'ai_action.failed', entityType: 'AiPendingAction', entityId: id, after: { actionType, error: message }, actorId: admin.id });
      return this.toView(failed);
    }
    const done = await this.prisma.aiPendingAction.update({ where: { id }, data: { result: { ok: true, ...outcome.result } as never } });
    await this.audit.record({ action: 'ai_action.confirm', entityType: 'AiPendingAction', entityId: id, after: { actionType, result: outcome.result }, actorId: admin.id });
    await outcome.after?.();
    return this.toView(done);
  }

  async reject(admin: AuthUser, id: string): Promise<AiPendingActionView> {
    const action = await this.loadOwned(admin, id);
    await this.assertDecidable(action);
    const res = await this.prisma.aiPendingAction.updateMany({
      where: { id, userId: admin.id, status: 'PENDING' },
      data: { status: 'REJECTED', decidedAt: new Date() },
    });
    if (res.count === 0) throw AppException.conflict('This action is no longer pending.', AiErrorCode.AI_ACTION_NOT_PENDING);
    await this.audit.record({ action: 'ai_action.reject', entityType: 'AiPendingAction', entityId: id, before: { status: 'PENDING' }, after: { status: 'REJECTED' }, actorId: admin.id });
    return this.toView(await this.loadOwned(admin, id));
  }

  async list(admin: AuthUser, q: { status?: AiActionStatus; page: number; pageSize: number }): Promise<Paginated<AiPendingActionView>> {
    await this.prisma.aiPendingAction.updateMany({ where: { userId: admin.id, status: 'PENDING', expiresAt: { lte: new Date() } }, data: { status: 'EXPIRED' } });
    const where = { userId: admin.id, ...(q.status ? { status: q.status } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.aiPendingAction.findMany({ where, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.aiPendingAction.count({ where }),
    ]);
    return paginated(rows.map((r) => this.toView(r)), total, q);
  }

  // ── execution ────────────────────────────────────────────────────────────
  private async execute(admin: AuthUser, action: AiPendingAction): Promise<ExecutionOutcome> {
    const type = action.actionType as AiActionType;
    if (type === 'DEACTIVATE_PRODUCT' || type === 'ACTIVATE_PRODUCT') {
      const p = action.payload as unknown as ProductActionPayload;
      const expectedFrom = type === 'DEACTIVATE_PRODUCT' ? 'ACTIVE' : 'ARCHIVED';
      await this.prisma.$transaction(async (tx) => {
        const current = await tx.product.findUnique({ where: { id: p.productId }, select: { status: true, deletedAt: true } });
        if (!current || current.deletedAt) throw AppException.notFound('Product');
        if (current.status !== expectedFrom) {
          throw AppException.conflict(`The product is now ${current.status}, so this change no longer applies.`, AiErrorCode.AI_ACTION_NOT_PENDING);
        }
        await tx.product.update({ where: { id: p.productId }, data: { status: p.toStatus } });
        await this.audit.record(
          {
            action: type === 'DEACTIVATE_PRODUCT' ? 'product.deactivate' : 'product.activate',
            entityType: 'Product',
            entityId: p.productId,
            before: { status: current.status },
            after: { status: p.toStatus, via: 'ai_action', aiActionId: action.id },
            actorId: admin.id,
          },
          tx,
        );
      });
      return {
        result: { productId: p.productId, status: p.toStatus },
        after: () => this.events.emit('product.changed', { productId: p.productId, sellerId: p.sellerId, change: type === 'DEACTIVATE_PRODUCT' ? 'archived' : 'updated' }),
      };
    }
    if (type === 'TOGGLE_COUPON') {
      const p = action.payload as unknown as CouponActionPayload;
      await this.prisma.$transaction(async (tx) => {
        const current = await tx.coupon.findUnique({ where: { id: p.couponId }, select: { isActive: true } });
        if (!current) throw AppException.notFound('Coupon');
        await tx.coupon.update({ where: { id: p.couponId }, data: { isActive: p.toActive } });
        await this.audit.record(
          { action: 'coupon.toggle', entityType: 'Coupon', entityId: p.couponId, before: { isActive: current.isActive }, after: { isActive: p.toActive, via: 'ai_action', aiActionId: action.id }, actorId: admin.id },
          tx,
        );
      });
      return { result: { couponId: p.couponId, code: p.code, isActive: p.toActive } };
    }
    if (type === 'ADJUST_STOCK') {
      const p = action.payload as unknown as StockActionPayload;
      const before = await this.prisma.inventory.findUnique({ where: { variantId: p.variantId }, select: { stock: true } });
      const stock = await this.inventory.adjust(p.variantId, { mode: p.mode, value: p.value, note: p.note ?? `AI admin action ${action.id}` }, admin.id);
      await this.audit.record({
        action: 'inventory.adjust',
        entityType: 'ProductVariant',
        entityId: p.variantId,
        before: { stock: before?.stock ?? 0 },
        after: { stock, mode: p.mode, value: p.value, via: 'ai_action', aiActionId: action.id },
        actorId: admin.id,
      });
      return {
        result: { variantId: p.variantId, sku: p.sku, stock },
        after: () => this.events.emit('product.changed', { productId: p.productId, sellerId: p.sellerId, change: 'stock' }),
      };
    }
    throw AppException.badRequest('Unknown action type.');
  }

  toView(a: AiPendingAction): AiPendingActionView {
    const status: AiActionStatus = a.status === 'PENDING' && a.expiresAt.getTime() <= Date.now() ? 'EXPIRED' : a.status;
    return {
      id: a.id,
      conversationId: a.conversationId,
      actionType: a.actionType as AiPendingActionView['actionType'],
      summary: a.summary,
      payload: (a.payload ?? {}) as Record<string, unknown>,
      requiredPermission: ACTION_PERMISSION[a.actionType as AiActionType] ?? 'unknown',
      status,
      result: (a.result ?? null) as Record<string, unknown> | null,
      expiresAt: a.expiresAt.toISOString(),
      decidedAt: a.decidedAt?.toISOString() ?? null,
      createdAt: a.createdAt.toISOString(),
    };
  }
}
