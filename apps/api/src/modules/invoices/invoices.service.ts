import { Injectable, Logger } from '@nestjs/common';
import { financialYear, INDIAN_STATES, isIntraState, type ISODate, type Paginated } from '@rshub/shared';
import { AppException } from '../../common/errors/app-exception.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { PrismaService, type Prisma, type Tx } from '../../common/prisma/prisma.service.js';
import { SettingsService } from '../../common/settings/settings.service.js';
import { StorageService } from '../../common/storage/storage.service.js';
import type { Invoice } from '../../generated/prisma/client.js';
import { renderInvoicePdf, type InvoicePdfData } from './invoice-pdf.js';
import { formatInvoiceNumber, parseInvoiceNumber, sellerCodeCandidates } from './invoice-number.js';

export interface AdminInvoiceRow {
  id: string;
  invoiceNumber: string;
  financialYear: string;
  issuedAt: ISODate;
  orderId: string;
  orderNumber: string;
  shipmentId: string;
  seller: { id: string; storeName: string; legalName: string; gstin: string | null };
  buyerName: string;
  placeOfSupply: string;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
}

export interface AdminInvoicesQuery {
  page: number;
  pageSize: number;
  sellerId?: string;
  financialYear?: string;
  from?: Date;
  to?: Date;
  q?: string;
}

/** "Maharashtra (27)" — the place of supply for goods is the delivery state. */
export function placeOfSupply(stateCode: string): string {
  const s = INDIAN_STATES.find((x) => x.code === stateCode);
  return s ? `${s.name} (${s.gstCode})` : stateCode;
}

/**
 * GST tax invoices: one per shipment (the seller's package), issued when the seller packs it.
 * Numbering is per seller per financial year from InvoiceSequence, incremented atomically inside the
 * caller's transaction so a rolled-back pack never burns a number (no gaps).
 */
@Injectable()
export class InvoicesService {
  private readonly logger = new Logger(InvoicesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly settings: SettingsService,
  ) {}

  /** Idempotent: returns the existing invoice if the shipment already has one. Call inside a transaction. */
  async createForShipment(tx: Tx, shipmentId: string, now = new Date()): Promise<Invoice> {
    const existing = await tx.invoice.findUnique({ where: { shipmentId } });
    if (existing) return existing;
    const shipment = await tx.shipment.findUnique({
      where: { id: shipmentId },
      select: {
        id: true,
        orderId: true,
        sellerId: true,
        seller: { select: { id: true, slug: true, gstin: true } },
        order: { select: { deliveryState: true, shippingAddress: true } },
        items: { where: { status: { not: 'CANCELLED' } }, select: { taxablePaise: true, cgstPaise: true, sgstPaise: true, igstPaise: true, netPaise: true } },
      },
    });
    if (!shipment) throw AppException.notFound('Shipment');
    if (shipment.items.length === 0) throw AppException.conflict('This package has no active items to invoice.');

    const fy = financialYear(now);
    const code = await this.sellerCode(tx, shipment.seller);
    const sequence = await this.nextSequence(tx, shipment.sellerId, fy);
    const addr = (shipment.order.shippingAddress ?? {}) as Record<string, unknown>;
    const sum = (k: 'taxablePaise' | 'cgstPaise' | 'sgstPaise' | 'igstPaise' | 'netPaise') => shipment.items.reduce((s, i) => s + i[k], 0);
    return tx.invoice.create({
      data: {
        invoiceNumber: formatInvoiceNumber(fy, code, sequence),
        shipmentId,
        orderId: shipment.orderId,
        sellerId: shipment.sellerId,
        financialYear: fy,
        sequence,
        placeOfSupply: placeOfSupply(shipment.order.deliveryState),
        sellerGstin: shipment.seller.gstin,
        buyerName: typeof addr.name === 'string' && addr.name ? addr.name : 'Customer',
        taxablePaise: sum('taxablePaise'),
        cgstPaise: sum('cgstPaise'),
        sgstPaise: sum('sgstPaise'),
        igstPaise: sum('igstPaise'),
        totalPaise: sum('netPaise'),
        issuedAt: now,
      },
    });
  }

  /** Atomic per-seller-per-FY counter (row lock serialises concurrent packs of the same seller). */
  private async nextSequence(tx: Tx, sellerId: string, fy: string): Promise<number> {
    const rows = await tx.$queryRaw<{ seq: number }[]>`
      INSERT INTO "InvoiceSequence" ("sellerId", "financialYear", "next") VALUES (${sellerId}, ${fy}, 2)
      ON CONFLICT ("sellerId", "financialYear") DO UPDATE SET "next" = "InvoiceSequence"."next" + 1
      RETURNING ("next" - 1)::int AS seq`;
    return Number(rows[0]!.seq);
  }

  /** The seller's permanent 3-4 char invoice code: read from its first invoice, else the first free candidate. */
  private async sellerCode(tx: Tx, seller: { id: string; slug: string }): Promise<string> {
    const first = await tx.invoice.findFirst({ where: { sellerId: seller.id }, orderBy: { issuedAt: 'asc' }, select: { invoiceNumber: true } });
    const known = first ? parseInvoiceNumber(first.invoiceNumber)?.code : null;
    if (known) return known;
    const candidates = sellerCodeCandidates(seller);
    const taken = await tx.$queryRaw<{ code: string }[]>`
      SELECT DISTINCT split_part("invoiceNumber", '-', 2) AS code FROM "Invoice"
      WHERE "sellerId" <> ${seller.id} AND split_part("invoiceNumber", '-', 2) = ANY(${candidates}::text[])`;
    const used = new Set(taken.map((r) => r.code));
    const code = candidates.find((c) => !used.has(c));
    if (!code) throw new Error(`No free invoice code for seller ${seller.id}`);
    return code;
  }

  // ── lookups with ownership ────────────────────────────────────────────────
  async idForCustomer(userId: string, orderId: string, shipmentId: string): Promise<string> {
    const inv = await this.prisma.invoice.findFirst({
      where: { shipmentId, orderId, order: { userId } },
      select: { id: true },
    });
    if (!inv) throw AppException.notFound('Invoice');
    return inv.id;
  }

  async idForSeller(sellerId: string, shipmentId: string): Promise<string> {
    const inv = await this.prisma.invoice.findFirst({ where: { shipmentId, sellerId }, select: { id: true } });
    if (!inv) throw AppException.notFound('Invoice');
    return inv.id;
  }

  // ── PDF ───────────────────────────────────────────────────────────────────
  /** Returns the cached PDF from private storage, rendering and caching it on first access. */
  async pdf(invoiceId: string): Promise<{ buffer: Buffer; fileName: string }> {
    const inv = await this.prisma.invoice.findUnique({ where: { id: invoiceId }, select: { id: true, invoiceNumber: true, pdfKey: true, sellerId: true, financialYear: true } });
    if (!inv) throw AppException.notFound('Invoice');
    const fileName = `Invoice-${inv.invoiceNumber}.pdf`;
    if (inv.pdfKey) {
      try {
        return { buffer: await this.storage.get(inv.pdfKey, 'private'), fileName };
      } catch (err) {
        this.logger.warn(`Cached invoice PDF ${inv.pdfKey} unreadable (${(err as Error).message}); re-rendering`);
      }
    }
    const buffer = await renderInvoicePdf(await this.pdfData(invoiceId));
    const key = `invoices/${inv.sellerId}/${inv.financialYear}/${inv.invoiceNumber}.pdf`;
    await this.storage.put(key, buffer, 'application/pdf', 'private');
    await this.prisma.invoice.update({ where: { id: inv.id }, data: { pdfKey: key } });
    return { buffer, fileName };
  }

  private async pdfData(invoiceId: string): Promise<InvoicePdfData> {
    const inv = await this.prisma.invoice.findUniqueOrThrow({
      where: { id: invoiceId },
      include: {
        seller: { select: { legalName: true, storeName: true, gstin: true, pickupLine1: true, pickupLine2: true, pickupCity: true, pickupState: true, pickupPincode: true } },
        order: { select: { orderNumber: true, placedAt: true, shippingAddress: true, deliveryState: true } },
        shipment: {
          select: {
            items: {
              orderBy: { createdAt: 'asc' },
              select: {
                title: true, variantTitle: true, sku: true, hsnCode: true, quantity: true, unitPricePaise: true, couponDiscountPaise: true,
                taxablePaise: true, gstRateBps: true, cgstPaise: true, sgstPaise: true, igstPaise: true, netPaise: true, status: true, cancelledAt: true,
              },
            },
          },
        },
      },
    });
    // Items that were part of the package when the invoice was issued.
    const items = inv.shipment.items.filter((i) => i.status !== 'CANCELLED' || (i.cancelledAt && i.cancelledAt > inv.issuedAt));
    const legal = (await this.settings.get('platform.legalEntity')) as { name?: string; gstin?: string } | null;
    const a = (inv.order.shippingAddress ?? {}) as Record<string, string | null | undefined>;
    const s = inv.seller;
    const anyIgst = items.some((i) => i.igstPaise > 0);
    const anySplit = items.some((i) => i.cgstPaise + i.sgstPaise > 0);
    const intraState = anyIgst ? false : anySplit ? true : isIntraState(s.pickupState, inv.order.deliveryState);
    const stateLabel = (code: string | null | undefined) => (code ? INDIAN_STATES.find((x) => x.code === code)?.name ?? code : '');
    return {
      invoiceNumber: inv.invoiceNumber,
      issuedAt: inv.issuedAt,
      orderNumber: inv.order.orderNumber,
      orderDate: inv.order.placedAt,
      placeOfSupply: inv.placeOfSupply,
      intraState,
      seller: {
        legalName: s.legalName,
        storeName: s.storeName,
        gstin: inv.sellerGstin,
        addressLines: [s.pickupLine1, s.pickupLine2, `${s.pickupCity}, ${stateLabel(s.pickupState)} - ${s.pickupPincode}`].filter((x): x is string => !!x),
      },
      marketplace: { name: legal?.name ?? 'RSHUB', gstin: legal?.gstin ? legal.gstin : null },
      buyer: {
        name: inv.buyerName,
        addressLines: [a.line1, a.line2, a.landmark ? `Landmark: ${a.landmark}` : null, `${a.city ?? ''}, ${stateLabel(a.state ?? inv.order.deliveryState)} - ${a.pincode ?? ''}`].filter(
          (x): x is string => !!x,
        ),
      },
      lines: items.map((i) => ({
        description: i.variantTitle ? `${i.title} (${i.variantTitle})` : i.title,
        sku: i.sku,
        hsn: i.hsnCode,
        qty: i.quantity,
        unitPricePaise: i.unitPricePaise,
        discountPaise: i.couponDiscountPaise,
        taxablePaise: i.taxablePaise,
        gstRateBps: i.gstRateBps,
        cgstPaise: i.cgstPaise,
        sgstPaise: i.sgstPaise,
        igstPaise: i.igstPaise,
        totalPaise: i.netPaise,
      })),
      totals: { taxablePaise: inv.taxablePaise, cgstPaise: inv.cgstPaise, sgstPaise: inv.sgstPaise, igstPaise: inv.igstPaise, totalPaise: inv.totalPaise },
    };
  }

  // ── admin list ────────────────────────────────────────────────────────────
  async list(q: AdminInvoicesQuery): Promise<Paginated<AdminInvoiceRow>> {
    const where: Prisma.InvoiceWhereInput = {
      ...(q.sellerId ? { sellerId: q.sellerId } : {}),
      ...(q.financialYear ? { financialYear: q.financialYear } : {}),
      ...(q.from || q.to ? { issuedAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
      ...(q.q
        ? { OR: [{ invoiceNumber: { contains: q.q, mode: 'insensitive' } }, { order: { orderNumber: { contains: q.q, mode: 'insensitive' } } }] }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
        ...skipTake(q),
        include: { seller: { select: { id: true, storeName: true, legalName: true } }, order: { select: { orderNumber: true } } },
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return paginated(
      rows.map((r) => ({
        id: r.id,
        invoiceNumber: r.invoiceNumber,
        financialYear: r.financialYear,
        issuedAt: r.issuedAt.toISOString(),
        orderId: r.orderId,
        orderNumber: r.order.orderNumber,
        shipmentId: r.shipmentId,
        seller: { id: r.seller.id, storeName: r.seller.storeName, legalName: r.seller.legalName, gstin: r.sellerGstin },
        buyerName: r.buyerName,
        placeOfSupply: r.placeOfSupply,
        taxablePaise: r.taxablePaise,
        cgstPaise: r.cgstPaise,
        sgstPaise: r.sgstPaise,
        igstPaise: r.igstPaise,
        totalPaise: r.totalPaise,
      })),
      total,
      q,
    );
  }
}
