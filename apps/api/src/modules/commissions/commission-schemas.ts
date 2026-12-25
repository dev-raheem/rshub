import { zId, zPaise } from '@rshub/shared';
import { z } from 'zod';
import { pageQuerySchema } from '../../common/http/pagination.js';
import { dateRangeQuerySchema, zIstDate } from './finance-utils.js';

export const commissionScopeSchema = z.enum(['DEFAULT', 'CATEGORY', 'SELLER', 'SELLER_CATEGORY']);
export type CommissionScopeInput = z.infer<typeof commissionScopeSchema>;
export const commissionStatusSchema = z.enum(['PENDING', 'ELIGIBLE', 'IN_PAYOUT', 'PAID', 'REVERSED']);

export const zRateBps = z.number().int().min(0, 'Rate cannot be negative').max(10_000, 'Rate cannot exceed 100% (10000 bps)');

/**
 * Which target ids a scope requires. Mirrors the DB CHECK constraint "CommissionRule_scope_valid".
 * Returns a list of human-readable problems (empty when consistent).
 */
export function scopeProblems(r: { scope: CommissionScopeInput; categoryId?: string | null; sellerId?: string | null }): { path: string; message: string }[] {
  const needsCategory = r.scope === 'CATEGORY' || r.scope === 'SELLER_CATEGORY';
  const needsSeller = r.scope === 'SELLER' || r.scope === 'SELLER_CATEGORY';
  const problems: { path: string; message: string }[] = [];
  if (needsCategory && !r.categoryId) problems.push({ path: 'categoryId', message: `categoryId is required for ${r.scope} rules` });
  if (!needsCategory && r.categoryId) problems.push({ path: 'categoryId', message: `categoryId must be omitted for ${r.scope} rules` });
  if (needsSeller && !r.sellerId) problems.push({ path: 'sellerId', message: `sellerId is required for ${r.scope} rules` });
  if (!needsSeller && r.sellerId) problems.push({ path: 'sellerId', message: `sellerId must be omitted for ${r.scope} rules` });
  return problems;
}

export const createCommissionRuleSchema = z
  .object({
    scope: commissionScopeSchema,
    categoryId: zId.nullable().optional(),
    sellerId: zId.nullable().optional(),
    rateBps: zRateBps,
    fixedFeePaise: zPaise.default(0),
    note: z.string().trim().max(300).nullable().optional(),
  })
  .superRefine((v, ctx) => {
    for (const p of scopeProblems(v)) ctx.addIssue({ code: 'custom', path: [p.path], message: p.message });
  });
export type CreateCommissionRuleInput = z.infer<typeof createCommissionRuleSchema>;

export const updateCommissionRuleSchema = z
  .object({
    rateBps: zRateBps.optional(),
    fixedFeePaise: zPaise.optional(),
    note: z.string().trim().max(300).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Provide at least one field to update' });
export type UpdateCommissionRuleInput = z.infer<typeof updateCommissionRuleSchema>;

const boolQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

export const commissionRuleListQuerySchema = pageQuerySchema.extend({
  scope: commissionScopeSchema.optional(),
  sellerId: zId.optional(),
  categoryId: zId.optional(),
  isActive: boolQuery.optional(),
});
export type CommissionRuleListQuery = z.infer<typeof commissionRuleListQuerySchema>;

export const commissionListQuerySchema = pageQuerySchema
  .extend({
    status: commissionStatusSchema.optional(),
    sellerId: zId.optional(),
    from: zIstDate.optional(),
    to: zIstDate.optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: '`from` must be on or before `to`', path: ['from'] });
export type CommissionListQuery = z.infer<typeof commissionListQuerySchema>;

export const commissionReportQuerySchema = z
  .object({ from: zIstDate.optional(), to: zIstDate.optional(), format: z.enum(['json', 'csv']).default('json') })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: '`from` must be on or before `to`', path: ['from'] });
export type CommissionReportQuery = z.infer<typeof commissionReportQuerySchema>;

export const commissionSummaryQuerySchema = dateRangeQuerySchema;
export type CommissionSummaryQuery = z.infer<typeof commissionSummaryQuerySchema>;
