import { inflateSync } from 'node:zlib';
import { isIntraState, splitInclusiveGst } from '@rshub/shared';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { InventoryService } from '../../src/modules/inventory/inventory.service.js';
import { CommissionSnapshotService } from '../../src/modules/order-state/commission-snapshot.service.js';
import type { PrismaService } from '../../src/common/prisma/prisma.service.js';
import { createProduct, createSeller, createUser, loginBearer } from './factories.js';

/**
 * Fixtures for the fulfilment / invoices e2e suites. Orders are written directly with Prisma (the
 * orders workstream owns checkout): an Order with items, one Shipment per seller, status CONFIRMED,
 * a Payment row, stock reserved through InventoryService and commissions snapshotted.
 */
let seq = 0;
const uniq = () => `${Date.now().toString(36)}${(seq++).toString(36)}`.toUpperCase();

export interface FulfilmentLine {
  variantId: string;
  quantity: number;
}

export interface FulfilmentOrderOpts {
  userId: string;
  lines: FulfilmentLine[];
  deliveryState?: string;
  pincode?: string;
  city?: string;
  paymentMethod?: 'COD' | 'RAZORPAY';
  shippingPaise?: number;
  codFeePaise?: number;
  /** confirmation time (default now) — set in the past to exercise SLA / overdue logic */
  confirmedAt?: Date;
}

export async function createFulfilmentOrder(app: NestExpressApplication, prisma: PrismaService, opts: FulfilmentOrderOpts) {
  const inventory = app.get(InventoryService);
  const commissions = app.get(CommissionSnapshotService);
  const deliveryState = opts.deliveryState ?? 'MH';
  const paymentMethod = opts.paymentMethod ?? 'COD';
  const shippingPaise = opts.shippingPaise ?? 0;
  const codFeePaise = opts.codFeePaise ?? 0;
  const confirmedAt = opts.confirmedAt ?? new Date();
  const id = uniq();

  const variants = await prisma.productVariant.findMany({
    where: { id: { in: opts.lines.map((l) => l.variantId) } },
    include: { product: { include: { seller: true, images: { orderBy: { position: 'asc' }, take: 1 } } } },
  });
  const byId = new Map(variants.map((v) => [v.id, v]));
  const priced = opts.lines.map((l) => {
    const v = byId.get(l.variantId);
    if (!v) throw new Error(`variant ${l.variantId} not found`);
    const lineTotal = v.pricePaise * l.quantity;
    const gst = splitInclusiveGst(lineTotal, v.product.gstRateBps, isIntraState(v.product.seller.pickupState, deliveryState));
    return { l, v, lineTotal, gst };
  });
  const itemsTotal = priced.reduce((s, p) => s + p.lineTotal, 0);
  const itemsMrp = priced.reduce((s, p) => s + p.v.mrpPaise * p.l.quantity, 0);
  const tax = priced.reduce((s, p) => s + p.gst.taxPaise, 0);
  const total = itemsTotal + shippingPaise + codFeePaise;

  return prisma.$transaction(async (tx) => {
    const order = await tx.order.create({
      data: {
        orderNumber: `RS${id}`.slice(0, 20),
        userId: opts.userId,
        status: 'CONFIRMED',
        paymentMethod,
        paymentStatus: paymentMethod === 'COD' ? 'PENDING' : 'CAPTURED',
        idempotencyKey: `idem-${id}`,
        shippingAddress: {
          name: 'Asha Verma',
          phone: '+919876543210',
          line1: '12 MG Road',
          line2: 'Flat 4B',
          landmark: 'Near City Park',
          city: opts.city ?? 'Pune',
          state: deliveryState,
          pincode: opts.pincode ?? '411001',
        },
        deliveryState,
        itemsMrpPaise: itemsMrp,
        itemsTotalPaise: itemsTotal,
        productDiscountPaise: itemsMrp - itemsTotal,
        shippingPaise,
        codFeePaise,
        taxIncludedPaise: tax,
        totalPaise: total,
        placedAt: new Date(confirmedAt.getTime() - 60_000),
        confirmedAt,
      },
    });
    const sellerIds = [...new Set(priced.map((p) => p.v.product.sellerId))];
    const shipments = new Map<string, string>();
    for (const sellerId of sellerIds) {
      const s = await tx.shipment.create({ data: { orderId: order.id, sellerId, status: 'CONFIRMED', createdAt: confirmedAt } });
      shipments.set(sellerId, s.id);
    }
    for (const p of priced) {
      await tx.orderItem.create({
        data: {
          orderId: order.id,
          shipmentId: shipments.get(p.v.product.sellerId)!,
          productId: p.v.productId,
          variantId: p.v.id,
          sellerId: p.v.product.sellerId,
          title: p.v.product.title,
          variantTitle: p.v.color ?? null,
          imageUrl: p.v.product.images[0]?.url ?? null,
          sku: p.v.sku,
          categoryId: p.v.product.categoryId,
          quantity: p.l.quantity,
          unitPricePaise: p.v.pricePaise,
          unitMrpPaise: p.v.mrpPaise,
          lineTotalPaise: p.lineTotal,
          netPaise: p.lineTotal,
          taxablePaise: p.gst.taxablePaise,
          gstRateBps: p.v.product.gstRateBps,
          cgstPaise: p.gst.cgstPaise,
          sgstPaise: p.gst.sgstPaise,
          igstPaise: p.gst.igstPaise,
          hsnCode: p.v.product.hsnCode,
          status: 'CONFIRMED',
          isReturnable: p.v.product.isReturnable,
          returnWindowDays: p.v.product.returnWindowDays,
        },
      });
    }
    await tx.payment.create({
      data: {
        orderId: order.id,
        provider: paymentMethod,
        status: paymentMethod === 'COD' ? 'PENDING' : 'CAPTURED',
        amountPaise: total,
        method: paymentMethod === 'COD' ? 'cod' : 'upi',
        providerOrderId: paymentMethod === 'COD' ? null : `order_${id}`,
        providerPaymentId: paymentMethod === 'COD' ? null : `pay_${id}`,
        capturedAt: paymentMethod === 'COD' ? null : confirmedAt,
      },
    });
    await inventory.reserve(tx, opts.lines, order.id);
    await commissions.createForOrder(tx, order.id);
    return { order, shipmentIds: sellerIds.map((sid) => ({ sellerId: sid, shipmentId: shipments.get(sid)! })) };
  });
}

/** An approved seller in `state` with a logged-in Bearer client and one product (stock 20). */
export async function fulfilmentSeller(app: NestExpressApplication, prisma: PrismaService, opts: { state?: string; pricePaise?: number; gstRateBps?: number } = {}) {
  const { user, seller } = await createSeller(prisma, { state: opts.state ?? 'MH' });
  const client = await loginBearer(app, user.email!);
  const { product, variants } = await createProduct(prisma, seller.id, { stock: 20, pricePaise: opts.pricePaise ?? 1_180_000, gstRateBps: opts.gstRateBps ?? 1800 });
  return { user, seller, client, product, variant: variants[0]! };
}

/** A customer with a logged-in Bearer client. */
export async function fulfilmentCustomer(app: NestExpressApplication, prisma: PrismaService) {
  const user = await createUser(prisma);
  return { user, client: await loginBearer(app, user.email!) };
}

/** An admin user with the given system roles (e.g. SUPPORT for orders.*, FINANCE for invoices.read). */
export async function fulfilmentAdmin(app: NestExpressApplication, prisma: PrismaService, roles: string[]) {
  const user = await createUser(prisma, { roles });
  return { user, client: await loginBearer(app, user.email!) };
}

export async function stockOf(prisma: PrismaService, variantId: string): Promise<number> {
  return (await prisma.inventory.findUniqueOrThrow({ where: { variantId } })).stock;
}

/** Collects a binary HTTP body (PDF downloads): `client.get(url).buffer(true).parse(binaryParser)`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function binaryParser(res: any, cb: (err: Error | null, body: any) => void): void {
  const stream = res as NodeJS.ReadableStream;
  const chunks: Buffer[] = [];
  stream.on('data', (c: Buffer) => chunks.push(Buffer.from(c)));
  stream.on('end', () => cb(null, Buffer.concat(chunks)));
  stream.on('error', (e: Error) => cb(e, Buffer.alloc(0)));
}

/**
 * Best-effort text of a pdfkit PDF for assertions: inflates the content streams and decodes the hex
 * strings pdfkit writes for the standard fonts (text runs are concatenated without separators).
 */
export function pdfText(pdf: Buffer): string {
  const raw = pdf.toString('latin1');
  const out: string[] = [];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
    const chunk = pdf.subarray(start, end);
    let content: string;
    try {
      content = inflateSync(chunk).toString('latin1');
    } catch {
      content = chunk.toString('latin1');
    }
    for (const h of content.matchAll(/<([0-9a-fA-F]+)>/g)) out.push(Buffer.from(h[1]!, 'hex').toString('latin1'));
    re.lastIndex = end;
  }
  return out.join('');
}
