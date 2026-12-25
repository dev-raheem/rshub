import { financialYear } from '@rshub/shared';
import { StorageService } from '../src/common/storage/storage.service.js';
import { FulfilmentModule } from '../src/modules/fulfilment/fulfilment.module.js';
import { InvoicesModule } from '../src/modules/invoices/invoices.module.js';
import { InvoicesService } from '../src/modules/invoices/invoices.service.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import {
  binaryParser,
  createFulfilmentOrder,
  fulfilmentAdmin,
  fulfilmentCustomer,
  fulfilmentSeller,
  pdfText,
} from './helpers/fulfilment.js';

type Seller = Awaited<ReturnType<typeof fulfilmentSeller>>;
type Client = Awaited<ReturnType<typeof fulfilmentCustomer>>['client'];

const API = '/api/v1';
const INVOICE_RE = /^\d{4}-[A-Z0-9]{3,4}-\d{6}$/;

describe('GST invoices (e2e)', () => {
  let t: TestApp;
  let customer: Awaited<ReturnType<typeof fulfilmentCustomer>>;
  let finance: Client;
  let support: Client;

  /** Order for `seller`, accepted by the seller; returns ids. */
  async function acceptedPackage(seller: Seller, opts: { qty?: number; deliveryState?: string } = {}) {
    const { order, shipmentIds } = await createFulfilmentOrder(t.app, t.prisma, {
      userId: customer.user.id,
      deliveryState: opts.deliveryState ?? 'MH',
      lines: [{ variantId: seller.variant.id, quantity: opts.qty ?? 1 }],
    });
    const shipmentId = shipmentIds[0]!.shipmentId;
    await seller.client.post(`${API}/seller/orders/${shipmentId}/accept`).expect(200);
    return { orderId: order.id, shipmentId };
  }

  beforeAll(async () => {
    t = await createTestApp({ features: [FulfilmentModule, InvoicesModule] });
    await t.reset();
    customer = await fulfilmentCustomer(t.app, t.prisma);
    finance = (await fulfilmentAdmin(t.app, t.prisma, ['FINANCE'])).client;
    support = (await fulfilmentAdmin(t.app, t.prisma, ['SUPPORT'])).client;
  });
  afterAll(async () => t.close());

  it('returns 404 until the package is packed', async () => {
    const seller = await fulfilmentSeller(t.app, t.prisma);
    const { orderId, shipmentId } = await acceptedPackage(seller);
    expect((await customer.client.get(`${API}/orders/${orderId}/shipments/${shipmentId}/invoice`).expect(404)).body.code).toBe('NOT_FOUND');
    await seller.client.get(`${API}/seller/orders/${shipmentId}/invoice`).expect(404);
    await finance.get(`${API}/admin/invoices/unknown-id/pdf`).expect(404);
    expect((await seller.client.get(`${API}/seller/orders/${shipmentId}`).expect(200)).body.invoice).toBeNull();
  });

  it('numbers invoices per seller per FY without gaps under concurrent packs', async () => {
    const seller = await fulfilmentSeller(t.app, t.prisma);
    const packages = [];
    for (let i = 0; i < 8; i++) packages.push(await acceptedPackage(seller));
    const results = await Promise.all(packages.map((p) => seller.client.post(`${API}/seller/orders/${p.shipmentId}/pack`, { weightGrams: 500 })));
    expect(results.map((r) => r.status)).toEqual(Array(8).fill(200));

    const invoices = await t.prisma.invoice.findMany({ where: { sellerId: seller.seller.id }, orderBy: { sequence: 'asc' } });
    expect(invoices.map((i) => i.sequence)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(new Set(invoices.map((i) => i.invoiceNumber)).size).toBe(8);
    const fy = financialYear();
    for (const inv of invoices) {
      expect(inv.invoiceNumber).toMatch(INVOICE_RE);
      expect(inv.invoiceNumber.length).toBeLessThanOrEqual(16);
      expect(inv.financialYear).toBe(fy);
      expect(inv.invoiceNumber.startsWith(`${fy.slice(2, 4)}${fy.slice(5, 7)}-`)).toBe(true);
      expect(inv.invoiceNumber.endsWith(`-${String(inv.sequence).padStart(6, '0')}`)).toBe(true);
    }
    // a seller's code never changes
    expect(new Set(invoices.map((i) => i.invoiceNumber.split('-')[1])).size).toBe(1);
    const seqRow = await t.prisma.invoiceSequence.findUniqueOrThrow({ where: { sellerId_financialYear: { sellerId: seller.seller.id, financialYear: fy } } });
    expect(seqRow.next).toBe(9);
  });

  it('never burns a number when the issuing transaction rolls back, and is idempotent per shipment', async () => {
    const seller = await fulfilmentSeller(t.app, t.prisma);
    const a = await acceptedPackage(seller);
    const b = await acceptedPackage(seller);
    const invoices = t.app.get(InvoicesService);
    await expect(
      t.prisma.$transaction(async (tx) => {
        await invoices.createForShipment(tx, a.shipmentId);
        throw new Error('simulated failure after numbering');
      }),
    ).rejects.toThrow('simulated failure');
    expect(await t.prisma.invoice.count({ where: { sellerId: seller.seller.id } })).toBe(0);

    await seller.client.post(`${API}/seller/orders/${b.shipmentId}/pack`, { weightGrams: 500 }).expect(200);
    await seller.client.post(`${API}/seller/orders/${a.shipmentId}/pack`, { weightGrams: 500 }).expect(200);
    const rows = await t.prisma.invoice.findMany({ where: { sellerId: seller.seller.id }, orderBy: { sequence: 'asc' } });
    expect(rows.map((r) => [r.shipmentId, r.sequence])).toEqual([
      [b.shipmentId, 1],
      [a.shipmentId, 2],
    ]);
    const again = await t.prisma.$transaction((tx) => invoices.createForShipment(tx, a.shipmentId));
    expect(again.id).toBe(rows[1]!.id);
    expect(await t.prisma.invoice.count({ where: { sellerId: seller.seller.id } })).toBe(2);
  });

  it('gives brand-new sellers distinct codes even when they invoice at the same instant', async () => {
    const s1 = await fulfilmentSeller(t.app, t.prisma);
    const s2 = await fulfilmentSeller(t.app, t.prisma);
    const p1 = await acceptedPackage(s1);
    const p2 = await acceptedPackage(s2);
    const [r1, r2] = await Promise.all([
      s1.client.post(`${API}/seller/orders/${p1.shipmentId}/pack`, { weightGrams: 500 }),
      s2.client.post(`${API}/seller/orders/${p2.shipmentId}/pack`, { weightGrams: 500 }),
    ]);
    expect([r1.status, r2.status]).toEqual([200, 200]);
    const n1 = r1.body.invoice.invoiceNumber as string;
    const n2 = r2.body.invoice.invoiceNumber as string;
    expect(n1).toMatch(INVOICE_RE);
    expect(n2).toMatch(INVOICE_RE);
    expect(n1.split('-')[1]).not.toBe(n2.split('-')[1]);
    expect(n1.endsWith('-000001') && n2.endsWith('-000001')).toBe(true);
  });

  describe('PDF rendering', () => {
    let intra: { invoiceId: string; orderId: string; shipmentId: string; seller: Seller };
    let inter: { invoiceId: string; seller: Seller };

    beforeAll(async () => {
      const sMh = await fulfilmentSeller(t.app, t.prisma, { state: 'MH' });
      await t.prisma.seller.update({ where: { id: sMh.seller.id }, data: { gstin: '27ABCDE1234F1Z5' } });
      const p = await acceptedPackage(sMh, { qty: 9 });
      const res = await sMh.client.post(`${API}/seller/orders/${p.shipmentId}/pack`, { weightGrams: 4000 }).expect(200);
      intra = { invoiceId: res.body.invoice.id, orderId: p.orderId, shipmentId: p.shipmentId, seller: sMh };

      const sKa = await fulfilmentSeller(t.app, t.prisma, { state: 'KA', pricePaise: 49_900, gstRateBps: 500 });
      const q = await acceptedPackage(sKa, { qty: 1 });
      const res2 = await sKa.client.post(`${API}/seller/orders/${q.shipmentId}/pack`, { weightGrams: 200 }).expect(200);
      inter = { invoiceId: res2.body.invoice.id, seller: sKa };
    });

    it('stores the GSTIN snapshot and GST split', async () => {
      const a = await t.prisma.invoice.findUniqueOrThrow({ where: { id: intra.invoiceId } });
      expect(a).toMatchObject({ sellerGstin: '27ABCDE1234F1Z5', taxablePaise: 9_000_000, cgstPaise: 810_000, sgstPaise: 810_000, igstPaise: 0, totalPaise: 10_620_000 });
      const b = await t.prisma.invoice.findUniqueOrThrow({ where: { id: inter.invoiceId } });
      expect(b).toMatchObject({ sellerGstin: null, placeOfSupply: 'Maharashtra (27)', taxablePaise: 47_524, cgstPaise: 0, sgstPaise: 0, igstPaise: 2_376, totalPaise: 49_900 });
    });

    it('renders an intra-state tax invoice (CGST/SGST, amount in lakh words)', async () => {
      const res = await customer.client.get(`${API}/orders/${intra.orderId}/shipments/${intra.shipmentId}/invoice`).buffer(true).parse(binaryParser).expect(200);
      const pdf = res.body as Buffer;
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
      expect(res.headers['cache-control']).toBe('private, no-store');
      const text = pdfText(pdf);
      for (const s of [
        'TAX INVOICE',
        intra.seller.seller.legalName,
        'GSTIN: 27ABCDE1234F1Z5',
        'Sold via RSHUB marketplace',
        'Asha Verma',
        '12 MG Road',
        'Maharashtra (27)',
        'HSN',
        'CGST',
        'SGST',
        '9%',
        '90,000.00',
        '1,06,200.00',
        'Indian Rupees One Lakh Six Thousand Two Hundred Only',
        'This is a computer generated invoice',
      ]) {
        expect(text).toContain(s);
      }
      expect(text).not.toContain('IGST');
    });

    it('renders an inter-state invoice (IGST) for an unregistered seller', async () => {
      const res = await inter.seller.client.get(`${API}/seller/orders/${(await t.prisma.invoice.findUniqueOrThrow({ where: { id: inter.invoiceId } })).shipmentId}/invoice`).buffer(true).parse(binaryParser).expect(200);
      expect(res.headers['content-disposition']).toMatch(/^attachment; filename="Invoice-.+\.pdf"$/);
      const text = pdfText(res.body as Buffer);
      expect(text).toContain('GSTIN: Unregistered');
      expect(text).toContain('IGST');
      expect(text).toContain('5%');
      expect(text).toContain('Indian Rupees Four Hundred Ninety Nine Only');
      expect(text).not.toContain('CGST');
    });

    it('caches the rendered PDF in private storage', async () => {
      const inv = await t.prisma.invoice.findUniqueOrThrow({ where: { id: intra.invoiceId } });
      expect(inv.pdfKey).toBe(`invoices/${intra.seller.seller.id}/${inv.financialYear}/${inv.invoiceNumber}.pdf`);
      // replace the cached object: the next download must come from storage, not a re-render
      const marker = Buffer.from('%PDF-1.3\n% cached copy\n');
      await t.app.get(StorageService).put(inv.pdfKey!, marker, 'application/pdf', 'private');
      const res = await finance.get(`${API}/admin/invoices/${inv.id}/pdf`).buffer(true).parse(binaryParser).expect(200);
      expect((res.body as Buffer).equals(marker)).toBe(true);
    });
  });

  describe('admin invoice register', () => {
    it('requires invoices.read', async () => {
      await support.get(`${API}/admin/invoices`).expect(403);
      await support.get(`${API}/admin/invoices/x/pdf`).expect(403);
      await customer.client.get(`${API}/admin/invoices`).expect(403);
    });

    it('lists with filters', async () => {
      const all = await finance.get(`${API}/admin/invoices?pageSize=100`).expect(200);
      expect(all.body.total).toBe(14);
      const row = all.body.items[0];
      expect(row).toMatchObject({ invoiceNumber: expect.stringMatching(INVOICE_RE), financialYear: financialYear(), buyerName: 'Asha Verma' });
      expect(row.seller).toMatchObject({ id: expect.any(String), storeName: expect.any(String), legalName: expect.any(String) });
      expect(row.taxablePaise + row.cgstPaise + row.sgstPaise + row.igstPaise).toBe(row.totalPaise);

      const one = all.body.items.find((r: { sellerGstin?: string; seller: { gstin: string | null } }) => r.seller.gstin === '27ABCDE1234F1Z5');
      const bySeller = await finance.get(`${API}/admin/invoices?sellerId=${one.seller.id}`).expect(200);
      expect(bySeller.body.items.map((r: { id: string }) => r.id)).toEqual([one.id]);
      const byNumber = await finance.get(`${API}/admin/invoices?q=${one.invoiceNumber}`).expect(200);
      expect(byNumber.body.total).toBe(1);
      const byFy = await finance.get(`${API}/admin/invoices?financialYear=${financialYear()}&pageSize=1`).expect(200);
      expect(byFy.body).toMatchObject({ total: 14, pageSize: 1, totalPages: 14 });
      expect((await finance.get(`${API}/admin/invoices?financialYear=2001-02`).expect(200)).body.total).toBe(0);
      expect((await finance.get(`${API}/admin/invoices?from=2099-01-01`).expect(200)).body.total).toBe(0);
      await finance.get(`${API}/admin/invoices?financialYear=2026`).expect(400);
    });
  });
});
