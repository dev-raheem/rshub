import { Injectable } from '@nestjs/common';
import { computeSettlement, resolveCommissionRule, type CommissionRuleLike } from '@rshub/shared';
import type { Tx } from '../../common/prisma/prisma.service.js';
import { SettingsService } from '../../common/settings/settings.service.js';

/**
 * Creates the immutable Commission record for each order item when an order is CONFIRMED
 * (COD at placement, online after verified payment). Rates are snapshotted so later rule changes
 * never alter historical settlements.
 */
@Injectable()
export class CommissionSnapshotService {
  constructor(private readonly settings: SettingsService) {}

  async createForOrder(tx: Tx, orderId: string): Promise<number> {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: { coupon: { select: { sellerId: true } }, items: { where: { commission: null }, select: { id: true, sellerId: true, categoryId: true, lineTotalPaise: true, taxablePaise: true, couponDiscountPaise: true } } },
    });
    if (!order || order.items.length === 0) return 0;

    const categories = await tx.category.findMany({
      where: { id: { in: [...new Set(order.items.map((i) => i.categoryId))] } },
      select: { id: true, path: true },
    });
    const pathOf = new Map(categories.map((c) => [c.id, c.path ? c.path.split('/') : [c.id]]));
    const allCategoryIds = [...new Set(categories.flatMap((c) => (c.path ? c.path.split('/') : [c.id])))];
    const sellerIds = [...new Set(order.items.map((i) => i.sellerId))];

    const rules = await tx.commissionRule.findMany({
      where: {
        isActive: true,
        OR: [{ scope: 'DEFAULT' }, { sellerId: { in: sellerIds } }, { scope: 'CATEGORY', categoryId: { in: allCategoryIds } }],
      },
    });
    const s = await this.settings.all();
    const defaultRate = Number(s['commission.defaultRateBps']);
    const fallback: CommissionRuleLike = { id: '', scope: 'DEFAULT', rateBps: defaultRate, fixedFeePaise: 0, isActive: true };

    let created = 0;
    for (const item of order.items) {
      const rule = resolveCommissionRule(rules, item.sellerId, pathOf.get(item.categoryId) ?? [item.categoryId]) ?? fallback;
      const sellerFunded = order.coupon?.sellerId === item.sellerId ? item.couponDiscountPaise : 0;
      const st = computeSettlement({
        lineTotalPaise: item.lineTotalPaise,
        taxablePaise: item.taxablePaise,
        rateBps: rule.rateBps,
        fixedFeePaise: rule.fixedFeePaise,
        commissionGstRateBps: Number(s['tax.commissionGstRateBps']),
        tcsRateBps: Number(s['tax.tcsRateBps']),
        tdsRateBps: Number(s['tax.tdsRateBps']),
        sellerFundedDiscountPaise: sellerFunded,
      });
      await tx.commission.create({
        data: {
          orderItemId: item.id,
          sellerId: item.sellerId,
          ruleId: rule.id || null,
          rateBps: rule.rateBps,
          grossPaise: st.grossPaise,
          commissionPaise: st.commissionPaise,
          fixedFeePaise: st.fixedFeePaise,
          gstOnFeesPaise: st.gstOnFeesPaise,
          tcsPaise: st.tcsPaise,
          tdsPaise: st.tdsPaise,
          netPayablePaise: st.netPayablePaise,
          status: 'PENDING',
        },
      });
      created++;
    }
    return created;
  }
}
