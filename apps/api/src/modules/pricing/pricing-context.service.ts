import { Injectable } from '@nestjs/common';
import { LIMITS, priceOrder, type CouponRule, type PricingResult } from '@rshub/shared';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { SettingsService } from '../../common/settings/settings.service.js';

export interface RequestedLine {
  variantId: string;
  quantity: number;
  /** cart item id (optional) — echoed back for cart views */
  cartItemId?: string;
}

export interface LoadedLine {
  cartItemId?: string;
  variantId: string;
  requestedQty: number;
  /** quantity that can actually be bought now (min(requested, stock, max per line)) */
  quantity: number;
  available: boolean;
  unavailableReason: 'NOT_FOUND' | 'INACTIVE' | 'OUT_OF_STOCK' | null;
  stock: number;
  productId: string;
  slug: string;
  title: string;
  variantTitle: string | null;
  sku: string;
  imageUrl: string | null;
  unitPricePaise: number;
  unitMrpPaise: number;
  gstRateBps: number;
  hsnCode: string;
  isCodAvailable: boolean;
  isReturnable: boolean;
  returnWindowDays: number;
  categoryId: string;
  categoryPath: string[];
  sellerId: string;
  sellerName: string;
  sellerStateCode: string;
}

export interface PricingOptions {
  userId?: string | null;
  couponCode?: string | null;
  /** two-letter state code of the delivery address (drives CGST/SGST vs IGST) */
  deliveryStateCode?: string | null;
  paymentMethod?: 'COD' | 'RAZORPAY' | null;
}

export interface PricedCart {
  lines: LoadedLine[];
  pricing: PricingResult;
  /** the coupon row if a code was supplied and exists */
  coupon: { id: string; code: string } | null;
  couponNotFound: boolean;
  warnings: string[];
}

/**
 * Loads live catalog data for cart lines and prices them with the shared pricing engine.
 * The single source of truth for cart views, checkout quotes and order placement.
 */
@Injectable()
export class PricingContextService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async loadLines(requested: RequestedLine[]): Promise<LoadedLine[]> {
    if (requested.length === 0) return [];
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: requested.map((r) => r.variantId) } },
      include: {
        inventory: { select: { stock: true } },
        images: { orderBy: { position: 'asc' }, take: 1, select: { url: true } },
        product: {
          include: {
            images: { orderBy: { position: 'asc' }, take: 1, select: { url: true } },
            category: { select: { id: true, path: true } },
            seller: { select: { id: true, storeName: true, pickupState: true, status: true } },
          },
        },
      },
    });
    const byId = new Map(variants.map((v) => [v.id, v]));
    return requested.map((r): LoadedLine => {
      const v = byId.get(r.variantId);
      if (!v) {
        return {
          cartItemId: r.cartItemId, variantId: r.variantId, requestedQty: r.quantity, quantity: 0, available: false,
          unavailableReason: 'NOT_FOUND', stock: 0, productId: '', slug: '', title: 'Unavailable item', variantTitle: null,
          sku: '', imageUrl: null, unitPricePaise: 0, unitMrpPaise: 0, gstRateBps: 0, hsnCode: '', isCodAvailable: false,
          isReturnable: false, returnWindowDays: 0, categoryId: '', categoryPath: [], sellerId: '', sellerName: '', sellerStateCode: '',
        };
      }
      const p = v.product;
      const visible = v.isActive && p.status === 'ACTIVE' && !p.deletedAt && p.seller.status === 'APPROVED';
      const stock = Math.max(0, v.inventory?.stock ?? 0);
      const quantity = visible ? Math.min(r.quantity, stock, LIMITS.maxQtyPerLine) : 0;
      return {
        cartItemId: r.cartItemId,
        variantId: v.id,
        requestedQty: r.quantity,
        quantity,
        available: visible && stock > 0,
        unavailableReason: !visible ? 'INACTIVE' : stock === 0 ? 'OUT_OF_STOCK' : null,
        stock,
        productId: p.id,
        slug: p.slug,
        title: p.title,
        variantTitle: v.title ?? ([v.color, v.size].filter(Boolean).join(' / ') || null),
        sku: v.sku,
        imageUrl: v.images[0]?.url ?? p.images[0]?.url ?? null,
        unitPricePaise: v.pricePaise,
        unitMrpPaise: Math.max(v.mrpPaise, v.pricePaise),
        gstRateBps: p.gstRateBps,
        hsnCode: p.hsnCode,
        isCodAvailable: p.isCodAvailable,
        isReturnable: p.isReturnable,
        returnWindowDays: p.returnWindowDays,
        categoryId: p.categoryId,
        categoryPath: p.category.path ? p.category.path.split('/') : [p.categoryId],
        sellerId: p.seller.id,
        sellerName: p.seller.storeName,
        sellerStateCode: p.seller.pickupState,
      };
    });
  }

  async price(requested: RequestedLine[], opts: PricingOptions = {}): Promise<PricedCart> {
    const lines = await this.loadLines(requested);
    const warnings: string[] = [];
    for (const l of lines) {
      if (!l.available) warnings.push(`"${l.title}" is currently unavailable and was not included in your total.`);
      else if (l.quantity < l.requestedQty) warnings.push(`Only ${l.quantity} unit(s) of "${l.title}" can be ordered right now.`);
    }
    const priceable = lines.filter((l) => l.available && l.quantity > 0);

    let couponRule: CouponRule | null = null;
    let couponRow: { id: string; code: string } | null = null;
    let couponNotFound = false;
    let userRedemptions = 0;
    let isFirstOrder = true;
    const code = opts.couponCode?.trim().toUpperCase();
    if (code) {
      const c = await this.prisma.coupon.findUnique({ where: { code } });
      if (!c) couponNotFound = true;
      else {
        couponRow = { id: c.id, code: c.code };
        couponRule = {
          code: c.code, type: c.type, value: c.value, maxDiscountPaise: c.maxDiscountPaise, minOrderPaise: c.minOrderPaise,
          startsAt: c.startsAt, endsAt: c.endsAt, isActive: c.isActive, usageLimit: c.usageLimit, usedCount: c.usedCount,
          usagePerUser: c.usagePerUser, firstOrderOnly: c.firstOrderOnly, categoryIds: c.categoryIds, sellerId: c.sellerId,
        };
        if (opts.userId) {
          userRedemptions = await this.prisma.couponRedemption.count({ where: { couponId: c.id, userId: opts.userId } });
          const placed = await this.prisma.order.count({
            where: { userId: opts.userId, status: { notIn: ['CANCELLED', 'PAYMENT_FAILED', 'PENDING_PAYMENT'] } },
          });
          isFirstOrder = placed === 0;
        }
      }
    }

    const pricing = priceOrder({
      lines: priceable.map((l) => ({
        key: l.variantId,
        unitPricePaise: l.unitPricePaise,
        unitMrpPaise: l.unitMrpPaise,
        quantity: l.quantity,
        gstRateBps: l.gstRateBps,
        sellerId: l.sellerId,
        sellerStateCode: l.sellerStateCode,
        categoryPath: l.categoryPath,
        isCodAvailable: l.isCodAvailable,
      })),
      settings: await this.settings.pricingSettings(),
      coupon: couponRule,
      deliveryStateCode: opts.deliveryStateCode ?? null,
      paymentMethod: opts.paymentMethod ?? null,
      userCouponRedemptions: userRedemptions,
      isFirstOrder,
    });
    return { lines, pricing, coupon: couponRow, couponNotFound, warnings };
  }
}
