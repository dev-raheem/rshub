import { UserContextService } from '../src/common/auth/user-context.service.js';
import { CryptoService } from '../src/common/crypto/crypto.service.js';
import { addIstDays, istDateString } from '../src/modules/commissions/finance-utils.js';
import { PayoutEligibilityService } from '../src/modules/payouts/payout-eligibility.service.js';
import { PayoutsModule } from '../src/modules/payouts/payouts.module.js';
import type { BearerClient } from './helpers/clients.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createProduct, createUser, loginBearer, userClient } from './helpers/factories.js';
import { createOrderWithItems, createSale, itemOf, parseCsv, RAW_ACCOUNT, sellerWithClient, type ItemSpec } from './helpers/sellers-fixtures.js';

const DAY = 86_400_000;
const HOUR = 3_600_000;

type Seller = { id: string; userId: string; client: BearerClient };

describe('Payouts: eligibility job, maker-checker, claims & exports (e2e)', () => {
  let t: TestApp;
  let maker: BearerClient;
  let makerId: string;
  let checker: BearerClient;
  let checkerId: string;
  let A: Seller;
  let B: Seller;
  let C: Seller; // suspended
  let customerId: string;
  let itemA: (over?: Partial<ItemSpec>) => ItemSpec;
  let itemB: (over?: Partial<ItemSpec>) => ItemSpec;
  let itemC: (over?: Partial<ItemSpec>) => ItemSpec;
  const c: Record<string, string> = {}; // commission ids by fixture name
  const payouts: Record<string, string> = {};
  const now = new Date();

  const commissionOf = async (spec: ItemSpec, createdAt = new Date(now.getTime() - 20 * DAY)) =>
    (await createSale(t.prisma, customerId, spec, { createdAt })).item.commission!.id;

  beforeAll(async () => {
    t = await createTestApp({ features: [PayoutsModule] });
    await t.reset();
    const m = await userClient(t.app, t.prisma, ['FINANCE']);
    maker = m.client;
    makerId = m.user.id;
    const k = await userClient(t.app, t.prisma, ['FINANCE']);
    checker = k.client;
    checkerId = k.user.id;
    const mk = async (status?: 'SUSPENDED'): Promise<Seller> => {
      const s = await sellerWithClient(t.app, t.prisma, { status });
      await t.prisma.seller.update({ where: { id: s.seller.id }, data: { bankAccountEncrypted: t.app.get(CryptoService).encrypt(RAW_ACCOUNT), bankAccountMasked: '••••••••9012' } });
      return { id: s.seller.id, userId: s.user.id, client: s.client };
    };
    A = await mk();
    B = await mk();
    C = await mk('SUSPENDED');
    customerId = (await createUser(t.prisma)).id;
    const pa = await createProduct(t.prisma, A.id, { title: 'Phone A' });
    const pb = await createProduct(t.prisma, B.id, { title: 'Phone B' });
    const pc = await createProduct(t.prisma, C.id, { title: 'Phone C' });
    itemA = (over = {}) => itemOf(pa, over);
    itemB = (over = {}) => itemOf(pb, over);
    itemC = (over = {}) => itemOf(pc, over);

    const delivered = { status: 'DELIVERED' as const, deliveredAt: new Date(now.getTime() - 10 * DAY) };
    c.A1 = await commissionOf(itemA({ ...delivered, unitPricePaise: 120_000, commission: { status: 'PENDING', eligibleAt: new Date(now.getTime() - HOUR) } }));
    c.A2 = await commissionOf(itemA({ ...delivered, unitPricePaise: 40_000, commission: { status: 'PENDING', eligibleAt: new Date(now.getTime() + 2 * DAY) } }));
    c.A3 = await commissionOf(itemA({ status: 'SHIPPED', commission: { status: 'PENDING', eligibleAt: null } }));
    c.A4 = await commissionOf(itemA({ status: 'RETURN_REQUESTED', commission: { status: 'PENDING', eligibleAt: new Date(now.getTime() - DAY) } }));
    c.A5 = await commissionOf(itemA({ status: 'RETURNED', commission: { status: 'REVERSED', eligibleAt: new Date(now.getTime() - DAY) } }));
    c.B1 = await commissionOf(itemB({ ...delivered, unitPricePaise: 300_000, commission: { status: 'PENDING', eligibleAt: new Date(now.getTime() - DAY) } }));
    c.C1 = await commissionOf(itemC({ ...delivered, commission: { status: 'PENDING', eligibleAt: new Date(now.getTime() - DAY) } }));
  });
  afterAll(async () => t.close());

  const status = async (id: string) => (await t.prisma.commission.findUniqueOrThrow({ where: { id } })).status;

  // ── eligibility job ────────────────────────────────────────────────────
  describe('eligibility job', () => {
    it('moves only delivered items whose window has passed to ELIGIBLE', async () => {
      const job = t.app.get(PayoutEligibilityService);
      expect(await job.runEligibility()).toEqual({ moved: 3, skipped: false });
      expect(await status(c.A1!)).toBe('ELIGIBLE');
      expect(await status(c.B1!)).toBe('ELIGIBLE');
      expect(await status(c.C1!)).toBe('ELIGIBLE');
      expect(await status(c.A2!)).toBe('PENDING'); // window still open
      expect(await status(c.A3!)).toBe('PENDING'); // not delivered
      expect(await status(c.A4!)).toBe('PENDING'); // return requested
      expect(await status(c.A5!)).toBe('REVERSED');
      expect(await job.runEligibility()).toEqual({ moved: 0, skipped: false });
      // once the window passes, the next run picks it up
      expect(await job.runEligibility(new Date(now.getTime() + 3 * DAY))).toEqual({ moved: 1, skipped: false });
      expect(await status(c.A2!)).toBe('ELIGIBLE');
    });

    it('skips when another instance holds the advisory lock', async () => {
      const job = t.app.get(PayoutEligibilityService);
      const result = await t.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('payouts:eligibility'))`;
        return job.runEligibility();
      });
      expect(result).toEqual({ moved: 0, skipped: true });
    });

    it('GET /admin/payouts/eligible summarises eligible lines per seller (payouts.read)', async () => {
      const customer = (await userClient(t.app, t.prisma)).client;
      await customer.get('/api/v1/admin/payouts/eligible').expect(403);
      const support = (await userClient(t.app, t.prisma, ['SUPPORT'])).client;
      await support.get('/api/v1/admin/payouts/eligible').expect(403);

      const res = await maker.get('/api/v1/admin/payouts/eligible').expect(200);
      expect(res.body.total).toBe(3);
      const lines = await t.prisma.commission.findMany({ where: { status: 'ELIGIBLE' } });
      const sumFor = (sellerId: string) => lines.filter((l) => l.sellerId === sellerId).reduce((s, l) => s + l.netPayablePaise, 0);
      const a = res.body.items.find((i: { sellerId: string }) => i.sellerId === A.id);
      expect(a).toMatchObject({ count: 2, grossPaise: 160_000, commissionPaise: 16_000, netPaise: sumFor(A.id), payable: true, sellerStatus: 'APPROVED' });
      expect(a.oldestEligibleAt).toBe(new Date(now.getTime() - HOUR).toISOString());
      expect(res.body.items.find((i: { sellerId: string }) => i.sellerId === C.id)).toMatchObject({ payable: false, sellerStatus: 'SUSPENDED', count: 1 });
      // sorted by net payable, largest first
      expect(res.body.items[0].sellerId).toBe(B.id);
    });
  });

  // ── creating payouts ───────────────────────────────────────────────────
  describe('POST /admin/payouts', () => {
    it('refuses suspended sellers, unknown sellers and sellers with nothing eligible', async () => {
      const suspended = await maker.post('/api/v1/admin/payouts', { sellerId: C.id }).expect(409);
      expect(suspended.body.code).toBe('SELLER_SUSPENDED');
      await maker.post('/api/v1/admin/payouts', { sellerId: 'no-such-seller' }).expect(404);
      const empty = await sellerWithClient(t.app, t.prisma);
      const nothing = await maker.post('/api/v1/admin/payouts', { sellerId: empty.seller.id }).expect(409);
      expect(nothing.body.code).toBe('NOTHING_ELIGIBLE');
      expect(await t.prisma.sellerPayout.count()).toBe(0); // rolled back
      await checker.post('/api/v1/admin/payouts', { sellerId: A.id, commissionIds: [] }).expect(400);
    });

    it('commissionIds are all-or-nothing (another seller’s line → 409, nothing claimed)', async () => {
      const res = await maker.post('/api/v1/admin/payouts', { sellerId: A.id, commissionIds: [c.A1, c.B1] }).expect(409);
      expect(res.body.code).toBe('COMMISSIONS_NOT_ELIGIBLE');
      expect(res.body.details).toEqual({ notEligible: [c.B1] });
      expect(await status(c.A1!)).toBe('ELIGIBLE');
      expect(await t.prisma.sellerPayout.count()).toBe(0);
    });

    it('claims the selected ELIGIBLE lines into a PENDING_APPROVAL payout with computed totals', async () => {
      const res = await maker.post('/api/v1/admin/payouts', { sellerId: A.id, commissionIds: [c.A1], notes: 'December cycle 1' }).expect(201);
      payouts.p1 = res.body.id;
      const line = await t.prisma.commission.findUniqueOrThrow({ where: { id: c.A1 } });
      expect(res.body.reference).toMatch(new RegExp(`^PO-${istDateString(new Date()).slice(0, 7).replace('-', '')}-[A-Z2-9]{6}$`));
      expect(res.body).toMatchObject({
        sellerId: A.id,
        status: 'PENDING_APPROVAL',
        itemCount: 1,
        grossPaise: line.grossPaise,
        commissionPaise: line.commissionPaise,
        feesPaise: line.fixedFeePaise + line.gstOnFeesPaise,
        taxesPaise: line.tcsPaise + line.tdsPaise,
        netPaise: line.netPayablePaise,
        notes: 'December cycle 1',
        createdBy: { id: makerId },
        approvedBy: null,
        sellerStatus: 'APPROVED',
        bank: { accountNumberMasked: '••••••••9012' },
      });
      expect(res.body.lines).toHaveLength(1);
      expect(res.body.lines[0]).toMatchObject({ id: c.A1, status: 'IN_PAYOUT', payoutId: payouts.p1, payoutReference: res.body.reference });
      expect(line).toMatchObject({ status: 'IN_PAYOUT', payoutId: payouts.p1 });
      expect(JSON.stringify(res.body)).not.toContain(RAW_ACCOUNT);
      const audit = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'payout.create', entityId: payouts.p1 } });
      expect(audit.actorId).toBe(makerId);
      expect((audit.after as { commissionIds: string[] }).commissionIds).toEqual([c.A1]);
    });

    it('upToDate only claims lines that became eligible on or before that IST day', async () => {
      c.A6 = await commissionOf(itemA({ status: 'DELIVERED', unitPricePaise: 25_000, commission: { status: 'ELIGIBLE', eligibleAt: new Date(now.getTime() - 3 * DAY) } }));
      const yesterday = addIstDays(istDateString(new Date()), -1);
      const res = await maker.post('/api/v1/admin/payouts', { sellerId: A.id, upToDate: yesterday }).expect(201);
      payouts.p2 = res.body.id;
      expect(res.body.lines.map((l: { id: string }) => l.id)).toEqual([c.A6]);
      expect(await status(c.A2!)).toBe('ELIGIBLE'); // eligible only from now+2d
    });
  });

  // ── maker-checker ──────────────────────────────────────────────────────
  describe('approval and payment', () => {
    it('the creator cannot approve their own payout (403)', async () => {
      const res = await maker.post(`/api/v1/admin/payouts/${payouts.p1}/approve`).expect(403);
      expect(res.body.code).toBe('PAYOUT_SELF_APPROVAL');
      expect((await t.prisma.sellerPayout.findUniqueOrThrow({ where: { id: payouts.p1 } })).status).toBe('PENDING_APPROVAL');
    });

    it('cannot be marked paid or reveal bank details before approval', async () => {
      const paid = await checker.post(`/api/v1/admin/payouts/${payouts.p1}/mark-paid`, { utrReference: 'HDFCN52026122500001' }).expect(409);
      expect(paid.body.code).toBe('INVALID_PAYOUT_STATUS');
      await checker.post(`/api/v1/admin/payouts/${payouts.p1}/bank-details`).expect(409);
    });

    it('a different user approves → APPROVED, seller notified; approving twice is 409', async () => {
      const res = await checker.post(`/api/v1/admin/payouts/${payouts.p1}/approve`).expect(200);
      expect(res.body).toMatchObject({ status: 'APPROVED', createdBy: { id: makerId }, approvedBy: { id: checkerId } });
      expect(res.body.approvedAt).toBeTruthy();
      expect(await t.prisma.notification.count({ where: { userId: A.userId, title: 'Payout approved' } })).toBe(1);
      expect(await t.prisma.auditLog.count({ where: { action: 'payout.approve', entityId: payouts.p1, actorId: checkerId } })).toBe(1);
      expect((await checker.post(`/api/v1/admin/payouts/${payouts.p1}/approve`).expect(409)).body.code).toBe('INVALID_PAYOUT_STATUS');
    });

    it('reveals the full bank account of an APPROVED payout to payouts.approve holders (audit-logged)', async () => {
      const res = await checker.post(`/api/v1/admin/payouts/${payouts.p1}/bank-details`).expect(200);
      expect(res.body).toMatchObject({ payoutId: payouts.p1, accountNumber: RAW_ACCOUNT, ifsc: 'HDFC0000001' });
      expect(res.headers['cache-control']).toContain('no-store');
      expect(await t.prisma.auditLog.count({ where: { action: 'payout.reveal_bank', entityId: payouts.p1, actorId: checkerId } })).toBe(1);
    });

    it('mark-paid records the UTR, moves lines to PAID and notifies the seller', async () => {
      const bad = await checker.post(`/api/v1/admin/payouts/${payouts.p1}/mark-paid`, { utrReference: 'x' }).expect(400);
      expect(bad.body.code).toBe('VALIDATION_FAILED');
      const future = await checker
        .post(`/api/v1/admin/payouts/${payouts.p1}/mark-paid`, { utrReference: 'HDFCN52026122500001', paidAt: new Date(Date.now() + DAY).toISOString() })
        .expect(400);
      expect(future.body.code).toBe('VALIDATION_FAILED');
      t.mail.outbox.length = 0;
      // the bank transfer happened after approval (a paidAt before approvedAt is rejected — see the settlement integrity test)
      const paidAt = new Date().toISOString();
      const res = await checker.post(`/api/v1/admin/payouts/${payouts.p1}/mark-paid`, { utrReference: 'hdfcn52026122500001', paidAt }).expect(200);
      expect(res.body).toMatchObject({ status: 'PAID', utrReference: 'HDFCN52026122500001', paidAt });
      expect(res.body.lines.every((l: { status: string }) => l.status === 'PAID')).toBe(true);
      expect(await status(c.A1!)).toBe('PAID');
      expect(await t.prisma.notification.count({ where: { userId: A.userId, title: { startsWith: 'Payout sent' } } })).toBe(1);
      expect(t.mail.outbox.some((m) => m.subject.startsWith('Payout sent') && m.text.includes('HDFCN52026122500001'))).toBe(true);
      const audit = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'payout.mark_paid', entityId: payouts.p1 } });
      expect(audit.after).toMatchObject({ utrReference: 'HDFCN52026122500001', linesPaid: 1 });
      expect((await checker.post(`/api/v1/admin/payouts/${payouts.p1}/mark-paid`, { utrReference: 'HDFCN52026122500002' }).expect(409)).body.code).toBe('INVALID_PAYOUT_STATUS');
    });

    it('PAID payouts cannot be cancelled', async () => {
      const res = await maker.post(`/api/v1/admin/payouts/${payouts.p1}/cancel`, { reason: 'Duplicate transfer' }).expect(409);
      expect(res.body.code).toBe('INVALID_PAYOUT_STATUS');
    });

    it('approval is refused while the seller is suspended', async () => {
      const s = await sellerWithClient(t.app, t.prisma);
      const p = await createProduct(t.prisma, s.seller.id);
      await commissionOf(itemOf(p, { status: 'DELIVERED', commission: { status: 'ELIGIBLE', eligibleAt: new Date(now.getTime() - DAY) } }));
      const created = await maker.post('/api/v1/admin/payouts', { sellerId: s.seller.id }).expect(201);
      await t.prisma.seller.update({ where: { id: s.seller.id }, data: { status: 'SUSPENDED' } });
      const res = await checker.post(`/api/v1/admin/payouts/${created.body.id}/approve`).expect(409);
      expect(res.body.code).toBe('SELLER_SUSPENDED');
      await maker.post(`/api/v1/admin/payouts/${created.body.id}/cancel`, { reason: 'Seller suspended' }).expect(200);
    });
  });

  // ── cancel ─────────────────────────────────────────────────────────────
  describe('cancel', () => {
    it('cancel returns the lines to ELIGIBLE so a later payout can claim them', async () => {
      const noReason = await maker.post(`/api/v1/admin/payouts/${payouts.p2}/cancel`, {}).expect(400);
      expect(noReason.body.code).toBe('VALIDATION_FAILED');
      const res = await maker.post(`/api/v1/admin/payouts/${payouts.p2}/cancel`, { reason: 'Seller asked to hold' }).expect(200);
      expect(res.body).toMatchObject({ status: 'CANCELLED', lines: [] });
      expect(res.body.notes).toContain('[Cancelled] Seller asked to hold');
      const line = await t.prisma.commission.findUniqueOrThrow({ where: { id: c.A6 } });
      expect(line).toMatchObject({ status: 'ELIGIBLE', payoutId: null });
      const audit = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'payout.cancel', entityId: payouts.p2 } });
      expect((audit.after as { releasedCommissionIds: string[] }).releasedCommissionIds).toEqual([c.A6]);
      expect((await maker.post(`/api/v1/admin/payouts/${payouts.p2}/cancel`, { reason: 'again' }).expect(409)).body.code).toBe('INVALID_PAYOUT_STATUS');

      const next = await maker.post('/api/v1/admin/payouts', { sellerId: A.id }).expect(201);
      payouts.p3 = next.body.id;
      expect(next.body.lines.map((l: { id: string }) => l.id).sort()).toEqual([c.A2, c.A6].sort());
      expect(next.body.itemCount).toBe(2);
    });
  });

  // ── concurrency ────────────────────────────────────────────────────────
  describe('claim race', () => {
    it('concurrent payout creations for the same seller never double-claim a commission', async () => {
      const lines: ItemSpec[] = Array.from({ length: 30 }, (_, i) =>
        itemB({ status: 'DELIVERED', unitPricePaise: 10_000 + i * 100, commission: { status: 'ELIGIBLE', eligibleAt: new Date(now.getTime() - DAY) } }),
      );
      await createOrderWithItems(t.prisma, { customerId, createdAt: new Date(now.getTime() - 15 * DAY), items: lines });
      const eligible = await t.prisma.commission.findMany({ where: { sellerId: B.id, status: 'ELIGIBLE' } });
      expect(eligible).toHaveLength(31);

      const results = await Promise.all(Array.from({ length: 4 }, (_, i) => (i % 2 ? checker : maker).post('/api/v1/admin/payouts', { sellerId: B.id })));
      const ok = results.filter((r) => r.status === 201);
      const failed = results.filter((r) => r.status !== 201);
      expect(ok).toHaveLength(1);
      expect(failed.map((r) => [r.status, r.body.code])).toEqual(Array(3).fill([409, 'NOTHING_ELIGIBLE']));
      payouts.race = ok[0]!.body.id;

      const rows = await t.prisma.commission.findMany({ where: { sellerId: B.id } });
      expect(rows.every((r) => r.status === 'IN_PAYOUT' && r.payoutId === payouts.race)).toBe(true);
      const payoutRows = await t.prisma.sellerPayout.findMany({ where: { sellerId: B.id } });
      expect(payoutRows).toHaveLength(1);
      expect(payoutRows[0]).toMatchObject({ itemCount: 31, netPaise: rows.reduce((s, r) => s + r.netPayablePaise, 0), grossPaise: rows.reduce((s, r) => s + r.grossPaise, 0) });
    });

    it('concurrent payouts with overlapping commissionIds: one wins, the other is rejected without partial claims', async () => {
      const extra = [];
      for (let i = 0; i < 3; i++) {
        extra.push(await commissionOf(itemA({ status: 'DELIVERED', commission: { status: 'ELIGIBLE', eligibleAt: new Date(now.getTime() - DAY) } })));
      }
      const [r1, r2] = await Promise.all([
        maker.post('/api/v1/admin/payouts', { sellerId: A.id, commissionIds: [extra[0], extra[1]] }),
        checker.post('/api/v1/admin/payouts', { sellerId: A.id, commissionIds: [extra[1], extra[2]] }),
      ]);
      expect([r1.status, r2.status].sort()).toEqual([201, 409]);
      const winner = r1.status === 201 ? r1 : r2;
      const loser = r1.status === 201 ? r2 : r1;
      expect(loser.body.code).toBe('COMMISSIONS_NOT_ELIGIBLE');
      expect(loser.body.details.notEligible).toEqual([extra[1]]);
      const loserOnly = r1.status === 201 ? extra[2]! : extra[0]!;
      expect(await status(loserOnly)).toBe('ELIGIBLE');
      expect(winner.body.itemCount).toBe(2);
      // tidy up so listing counts below stay simple
      await maker.post(`/api/v1/admin/payouts/${winner.body.id}/cancel`, { reason: 'Test cleanup' }).expect(200);
      payouts.cancelledOverlap = winner.body.id;
    });
  });

  // ── reads & export ─────────────────────────────────────────────────────
  describe('listing, detail and CSV export', () => {
    it('GET /admin/payouts filters by status, seller and reference', async () => {
      const paid = await maker.get('/api/v1/admin/payouts?status=PAID').expect(200);
      expect(paid.body.items.map((p: { id: string }) => p.id)).toEqual([payouts.p1]);
      expect(paid.body.items[0]).toMatchObject({ createdBy: { id: makerId }, approvedBy: { id: checkerId }, sellerName: expect.any(String) });
      const b = await maker.get(`/api/v1/admin/payouts?sellerId=${B.id}`).expect(200);
      expect(b.body.items.map((p: { id: string }) => p.id)).toEqual([payouts.race]);
      const ref = (await t.prisma.sellerPayout.findUniqueOrThrow({ where: { id: payouts.p3 } })).reference;
      const byRef = await maker.get(`/api/v1/admin/payouts?reference=${ref.toLowerCase()}`).expect(200);
      expect(byRef.body.items.map((p: { id: string }) => p.id)).toEqual([payouts.p3]);
      const all = await maker.get('/api/v1/admin/payouts').expect(200);
      expect(all.body.total).toBe(6);
      const customer = (await userClient(t.app, t.prisma)).client;
      await customer.get('/api/v1/admin/payouts').expect(403);
      await maker.get('/api/v1/admin/payouts/nope').expect(404);
    });

    it('GET /admin/payouts/:id/export.csv exports the lines + a TOTAL row (audit-logged)', async () => {
      const detail = await maker.get(`/api/v1/admin/payouts/${payouts.race}`).expect(200);
      expect(detail.body.lines).toHaveLength(31);
      const res = await maker.get(`/api/v1/admin/payouts/${payouts.race}/export.csv`).expect(200);
      expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(res.headers['content-disposition']).toBe(`attachment; filename="${detail.body.reference}.csv"`);
      const rows = parseCsv(res.text);
      expect(rows[0]!.slice(0, 4)).toEqual(['Payout reference', 'Payout status', 'Seller', 'Order number']);
      expect(rows).toHaveLength(1 + 31 + 1);
      expect(rows.slice(1).every((r) => r[0] === detail.body.reference)).toBe(true);
      const total = rows.at(-1)!;
      expect(total[3]).toBe('TOTAL');
      expect(total[6]).toBe('31');
      expect(total[14]).toBe((detail.body.netPaise / 100).toFixed(2));
      const lineNet = rows.slice(1, -1).reduce((s, r) => s + Math.round(Number(r[14]) * 100), 0);
      expect(lineNet).toBe(detail.body.netPaise);
      expect(res.text).not.toContain(RAW_ACCOUNT);
      expect(await t.prisma.auditLog.count({ where: { action: 'payout.export', entityId: payouts.race, actorId: makerId } })).toBe(1);
    });
  });

  describe('seller payout endpoints', () => {
    it('GET /seller/payouts lists only the caller’s payouts', async () => {
      const res = await A.client.get('/api/v1/seller/payouts').expect(200);
      expect(res.body.total).toBe(4); // p1, p2 (cancelled), p3, overlap (cancelled)
      expect(res.body.items.every((p: { sellerId: string }) => p.sellerId === A.id)).toBe(true);
      expect(res.body.items[0].createdBy).toBeUndefined();
      const paid = await A.client.get('/api/v1/seller/payouts?status=PAID').expect(200);
      expect(paid.body.items.map((p: { id: string }) => p.id)).toEqual([payouts.p1]);
      const b = await B.client.get('/api/v1/seller/payouts').expect(200);
      expect(b.body.items.map((p: { id: string }) => p.id)).toEqual([payouts.race]);
    });

    it('GET /seller/payouts/:id returns own payouts with lines; others are 404', async () => {
      const res = await A.client.get(`/api/v1/seller/payouts/${payouts.p1}`).expect(200);
      expect(res.body).toMatchObject({ id: payouts.p1, status: 'PAID', utrReference: 'HDFCN52026122500001', bank: { accountNumberMasked: '••••••••9012' } });
      expect(res.body.lines.map((l: { id: string }) => l.id)).toEqual([c.A1]);
      expect(JSON.stringify(res.body)).not.toContain(RAW_ACCOUNT);
      await A.client.get(`/api/v1/seller/payouts/${payouts.race}`).expect(404);
      await B.client.get(`/api/v1/seller/payouts/${payouts.p1}`).expect(404);
      // admin-only routes stay closed to sellers
      await A.client.get(`/api/v1/admin/payouts/${payouts.p1}`).expect(403);
      await A.client.post('/api/v1/admin/payouts', { sellerId: A.id }).expect(403);
    });

    it('suspended sellers cannot open the seller payout pages', async () => {
      const res = await C.client.get('/api/v1/seller/payouts').expect(403);
      expect(res.body.code).toBe('SELLER_NOT_APPROVED');
    });
  });
  // ── hardening (regressions) ────────────────────────────────────────────
  describe('settlement integrity', () => {
    /** A fresh approved seller with `n` ELIGIBLE, DELIVERED lines. */
    const freshSeller = async (n: number) => {
      const s = await sellerWithClient(t.app, t.prisma);
      const p = await createProduct(t.prisma, s.seller.id);
      const ids: string[] = [];
      for (let i = 0; i < n; i++) {
        ids.push(await commissionOf(itemOf(p, { status: 'DELIVERED', commission: { status: 'ELIGIBLE', eligibleAt: new Date(now.getTime() - DAY) } })));
      }
      return { ...s, ids };
    };
    const itemStatus = async (commissionId: string, status: 'RETURNED' | 'RETURN_REQUESTED' | 'REFUNDED') => {
      const row = await t.prisma.commission.findUniqueOrThrow({ where: { id: commissionId }, select: { orderItemId: true } });
      await t.prisma.orderItem.update({ where: { id: row.orderItemId }, data: { status } });
    };

    it('never claims an ELIGIBLE line whose item is no longer DELIVERED', async () => {
      const s = await freshSeller(2);
      await itemStatus(s.ids[1]!, 'RETURNED');
      const res = await maker.post('/api/v1/admin/payouts', { sellerId: s.seller.id }).expect(201);
      expect(res.body.lines.map((l: { id: string }) => l.id)).toEqual([s.ids[0]]);
      expect(await status(s.ids[1]!)).toBe('ELIGIBLE');
      const explicit = await maker.post('/api/v1/admin/payouts', { sellerId: s.seller.id, commissionIds: [s.ids[1]] }).expect(409);
      expect(explicit.body.code).toBe('NOTHING_ELIGIBLE');
    });

    it('cancel re-checks each line: returned → REVERSED, open return → PENDING, delivered → ELIGIBLE', async () => {
      const s = await freshSeller(3);
      const created = await maker.post('/api/v1/admin/payouts', { sellerId: s.seller.id }).expect(201);
      expect(created.body.itemCount).toBe(3);
      // the items change while the lines sit IN_PAYOUT (order-state side effects skip IN_PAYOUT lines)
      await itemStatus(s.ids[1]!, 'REFUNDED');
      await itemStatus(s.ids[2]!, 'RETURN_REQUESTED');
      await maker.post(`/api/v1/admin/payouts/${created.body.id}/cancel`, { reason: 'Recompute after returns' }).expect(200);
      const rows = await t.prisma.commission.findMany({ where: { id: { in: s.ids } } });
      const of = (id: string) => rows.find((r) => r.id === id)!;
      expect(of(s.ids[0]!)).toMatchObject({ status: 'ELIGIBLE', payoutId: null });
      expect(of(s.ids[1]!)).toMatchObject({ status: 'REVERSED', payoutId: null });
      expect(of(s.ids[2]!)).toMatchObject({ status: 'PENDING', payoutId: null });
      const audit = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'payout.cancel', entityId: created.body.id } });
      expect(audit.after).toMatchObject({ restoredTo: { ELIGIBLE: [s.ids[0]], REVERSED: [s.ids[1]], PENDING: [s.ids[2]] } });
      // the job does not re-promote the line while the return is open
      await t.app.get(PayoutEligibilityService).runEligibility();
      expect(await status(s.ids[2]!)).toBe('PENDING');
    });

    it('an admin who owns the seller account can neither create nor approve its payout', async () => {
      const s = await freshSeller(1);
      const finance = await t.prisma.role.findUniqueOrThrow({ where: { key: 'FINANCE' } });
      await t.prisma.userRole.create({ data: { userId: s.user.id, roleId: finance.id } });
      await t.app.get(UserContextService).invalidate(s.user.id);
      const owner = await loginBearer(t.app, s.user.email!);
      const own = await owner.post('/api/v1/admin/payouts', { sellerId: s.seller.id }).expect(403);
      expect(own.body.code).toBe('PAYOUT_SELF_DEALING');
      const created = await maker.post('/api/v1/admin/payouts', { sellerId: s.seller.id }).expect(201);
      const approve = await owner.post(`/api/v1/admin/payouts/${created.body.id}/approve`).expect(403);
      expect(approve.body.code).toBe('PAYOUT_SELF_DEALING');
      expect((await t.prisma.sellerPayout.findUniqueOrThrow({ where: { id: created.body.id } })).status).toBe('PENDING_APPROVAL');
    });

    it('mark-paid rejects a UTR already used by another paid payout and a paidAt before approval', async () => {
      const s = await freshSeller(1);
      const created = await maker.post('/api/v1/admin/payouts', { sellerId: s.seller.id }).expect(201);
      await checker.post(`/api/v1/admin/payouts/${created.body.id}/approve`).expect(200);
      const dup = await checker.post(`/api/v1/admin/payouts/${created.body.id}/mark-paid`, { utrReference: 'HDFCN52026122500001' }).expect(409);
      expect(dup.body.code).toBe('DUPLICATE_UTR');
      const early = await checker
        .post(`/api/v1/admin/payouts/${created.body.id}/mark-paid`, { utrReference: 'HDFCN52026122509999', paidAt: new Date(Date.now() - DAY).toISOString() })
        .expect(400);
      expect(early.body.code).toBe('INVALID_PAID_AT');
      expect(await status(s.ids[0]!)).toBe('IN_PAYOUT');
      const ok = await checker.post(`/api/v1/admin/payouts/${created.body.id}/mark-paid`, { utrReference: 'HDFCN52026122509999' }).expect(200);
      expect(ok.body.status).toBe('PAID');
    });
  });
});
