import { randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { computeSettlement } from '@rshub/shared';
import type { PrismaService } from '../../src/common/prisma/prisma.service.js';
import { StorageService } from '../../src/common/storage/storage.service.js';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { createSeller, loginBearer } from './factories.js';

/**
 * Fixtures for the sellers-finance e2e suites (sellers*, commissions*, payouts*).
 * Orders, items and commission rows are written directly with Prisma so these suites never depend on
 * the checkout / orders workstreams.
 */
let seq = 0;
const uniq = () => `${Date.now().toString(36)}${(seq++).toString(36)}`.toUpperCase();

type OrderStatus = Prisma.OrderItemCreateInput['status'];
type CommissionStatus = NonNullable<Prisma.CommissionCreateInput['status']>;

export const RAW_PAN = 'ABCDE1234F';
export const RAW_ACCOUNT = '123456789012';

/** A valid POST /seller/register body (override any field). */
export function registrationBody(over: Record<string, unknown> = {}) {
  return {
    storeName: 'Sharma Electronics',
    legalName: 'Sharma Electronics Private Limited',
    businessType: 'PRIVATE_LIMITED',
    gstin: '27AAAPL1234C1Z5',
    pan: RAW_PAN,
    email: 'owner@sharma-electronics.in',
    phone: '9876543210',
    description: 'Mobiles, laptops and accessories from Pune.',
    pickupAddress: { line1: '12 MG Road', line2: 'Camp', city: 'Pune', state: 'MH', pincode: '411001' },
    bank: { accountHolder: 'Ravi Sharma', accountNumber: RAW_ACCOUNT, ifsc: 'HDFC0001234', bankName: 'HDFC Bank' },
    ...over,
  };
}

/** Minimal bytes that detectFileType() recognises as a PDF. */
export function pdfBytes(): Buffer {
  return Buffer.from(`%PDF-1.4\n% RSHUB test KYC ${randomBytes(8).toString('hex')}\n%%EOF\n`);
}

/** Put a KYC file straight into PRIVATE storage under `kyc/<sellerId>/` (what POST /uploads/kyc does). */
export async function putKycFile(app: NestExpressApplication, sellerId: string): Promise<string> {
  const key = `kyc/${sellerId}/${randomBytes(12).toString('hex')}.pdf`;
  await app.get(StorageService).put(key, pdfBytes(), 'application/pdf', 'private');
  return key;
}

/** A seller (any status) plus a logged-in Bearer client for its owner. */
export async function sellerWithClient(
  app: NestExpressApplication,
  prisma: PrismaService,
  opts: { status?: 'APPROVED' | 'PENDING_REVIEW' | 'SUSPENDED' | 'DRAFT' | 'REJECTED'; state?: string } = {},
) {
  const base = await createSeller(prisma, { state: opts.state, status: opts.status === 'PENDING_REVIEW' ? 'PENDING_REVIEW' : 'APPROVED' });
  const seller =
    opts.status && opts.status !== 'APPROVED' && opts.status !== 'PENDING_REVIEW'
      ? await prisma.seller.update({ where: { id: base.seller.id }, data: { status: opts.status } })
      : base.seller;
  return { user: base.user, seller, client: await loginBearer(app, base.user.email!) };
}

export interface ItemSpec {
  productId: string;
  variantId: string;
  sellerId: string;
  categoryId: string;
  title?: string;
  sku?: string;
  quantity?: number;
  unitPricePaise?: number;
  status?: OrderStatus;
  deliveredAt?: Date | null;
  /** false = no Commission row; otherwise the row's status / eligibleAt (amounts are computed) */
  commission?: false | { status?: CommissionStatus; eligibleAt?: Date | null; rateBps?: number; fixedFeePaise?: number };
}

export interface CreatedItem {
  id: string;
  netPaise: number;
  quantity: number;
  commission: { id: string; netPayablePaise: number; grossPaise: number; status: CommissionStatus } | null;
}

/**
 * An order for `customerId` with the given items (each optionally with its Commission snapshot).
 * `confirmed: false` leaves Order.confirmedAt null (unpaid online order — excluded from seller sales).
 */
export async function createOrderWithItems(
  prisma: PrismaService,
  opts: { customerId: string; createdAt?: Date; confirmed?: boolean; orderStatus?: OrderStatus; items: ItemSpec[] },
): Promise<{ order: { id: string; orderNumber: string }; items: CreatedItem[] }> {
  const at = opts.createdAt ?? new Date();
  const id = uniq();
  const lines = opts.items.map((i) => {
    const quantity = i.quantity ?? 1;
    const unit = i.unitPricePaise ?? 100_000;
    const lineTotal = unit * quantity;
    return { spec: i, quantity, unit, lineTotal, taxable: Math.round((lineTotal * 10_000) / 11_800) };
  });
  const total = lines.reduce((s, l) => s + l.lineTotal, 0);
  const confirmed = opts.confirmed ?? true;
  const order = await prisma.order.create({
    data: {
      orderNumber: `RS-SF-${id}`,
      userId: opts.customerId,
      status: opts.orderStatus ?? (confirmed ? 'CONFIRMED' : 'PENDING_PAYMENT'),
      paymentMethod: 'COD',
      paymentStatus: 'PENDING',
      idempotencyKey: `sf-${id}`,
      shippingAddress: { name: 'Asha Verma', line1: '12 MG Road', city: 'Pune', state: 'MH', pincode: '411001' },
      deliveryState: 'MH',
      itemsMrpPaise: total,
      itemsTotalPaise: total,
      productDiscountPaise: 0,
      totalPaise: total,
      placedAt: at,
      confirmedAt: confirmed ? at : null,
      createdAt: at,
    },
    select: { id: true, orderNumber: true },
  });
  const items: CreatedItem[] = [];
  for (const [n, l] of lines.entries()) {
    const status = l.spec.status ?? 'CONFIRMED';
    const item = await prisma.orderItem.create({
      data: {
        orderId: order.id,
        productId: l.spec.productId,
        variantId: l.spec.variantId,
        sellerId: l.spec.sellerId,
        categoryId: l.spec.categoryId,
        title: l.spec.title ?? `Item ${id}-${n}`,
        sku: l.spec.sku ?? `SKU-SF-${id}-${n}`,
        quantity: l.quantity,
        unitPricePaise: l.unit,
        unitMrpPaise: l.unit,
        lineTotalPaise: l.lineTotal,
        netPaise: l.lineTotal,
        taxablePaise: l.taxable,
        gstRateBps: 1800,
        hsnCode: '8517',
        status,
        deliveredAt: l.spec.deliveredAt ?? null,
        cancelledAt: status === 'CANCELLED' ? at : null,
        createdAt: at,
      },
      select: { id: true, netPaise: true, quantity: true },
    });
    let commission: CreatedItem['commission'] = null;
    if (l.spec.commission !== false) {
      const c = l.spec.commission ?? {};
      const st = computeSettlement({
        lineTotalPaise: l.lineTotal,
        taxablePaise: l.taxable,
        rateBps: c.rateBps ?? 1000,
        fixedFeePaise: c.fixedFeePaise ?? 0,
        commissionGstRateBps: 1800,
        tcsRateBps: 50,
        tdsRateBps: 10,
      });
      const row = await prisma.commission.create({
        data: {
          orderItemId: item.id,
          sellerId: l.spec.sellerId,
          rateBps: c.rateBps ?? 1000,
          ...st,
          status: c.status ?? 'PENDING',
          eligibleAt: c.eligibleAt ?? null,
          createdAt: at,
        },
        select: { id: true, netPayablePaise: true, grossPaise: true, status: true },
      });
      commission = row;
    }
    items.push({ ...item, commission });
  }
  return { order, items };
}

/** One-item order shortcut. */
export async function createSale(prisma: PrismaService, customerId: string, item: ItemSpec, opts: { createdAt?: Date; confirmed?: boolean } = {}) {
  const res = await createOrderWithItems(prisma, { customerId, createdAt: opts.createdAt, confirmed: opts.confirmed, items: [item] });
  return { order: res.order, item: res.items[0]! };
}

/** Item spec for a product row created with the shared `createProduct` factory. */
export function itemOf(
  p: { product: { id: string; sellerId: string; categoryId: string; title: string }; variants: { id: string; sku: string }[] },
  over: Partial<ItemSpec> & { variantIndex?: number } = {},
): ItemSpec {
  const v = p.variants[over.variantIndex ?? 0]!;
  const { variantIndex: _v, ...rest } = over;
  return { productId: p.product.id, variantId: v.id, sellerId: p.product.sellerId, categoryId: p.product.categoryId, title: p.product.title, sku: v.sku, ...rest };
}

/** Parse a CSV produced by finance-utils.toCsv (no embedded newlines in our fixtures). */
export function parseCsv(text: string): string[][] {
  return text
    .replace(/^\uFEFF/, '')
    .split('\r\n')
    .filter((l) => l.length > 0)
    .map((line) => {
      const out: string[] = [];
      let cur = '';
      let quoted = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i]!;
        if (quoted) {
          if (ch === '"' && line[i + 1] === '"') {
            cur += '"';
            i++;
          } else if (ch === '"') quoted = false;
          else cur += ch;
        } else if (ch === '"') quoted = true;
        else if (ch === ',') {
          out.push(cur);
          cur = '';
        } else cur += ch;
      }
      out.push(cur);
      return out;
    });
}
