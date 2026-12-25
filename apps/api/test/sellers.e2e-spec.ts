import { CryptoService } from '../src/common/crypto/crypto.service.js';
import { DomainEvents } from '../src/common/events/domain-events.js';
import { StorageService } from '../src/common/storage/storage.service.js';
import { publicProductWhere } from '../src/modules/catalog/product-card.js';
import { SellersModule } from '../src/modules/sellers/sellers.module.js';
import type { BearerClient } from './helpers/clients.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createProduct, loginBearer, userClient } from './helpers/factories.js';
import { pdfBytes, putKycFile, RAW_ACCOUNT, RAW_PAN, registrationBody } from './helpers/sellers-fixtures.js';

describe('Seller onboarding, KYC & admin seller management (e2e)', () => {
  let t: TestApp;
  let admin: BearerClient;
  let adminId: string;
  let finance: BearerClient;
  let applicant: BearerClient;
  let applicantUserId: string;
  let sellerId: string;
  const statusEvents: { sellerId: string; userId: string; status: string }[] = [];
  const docIds: Record<string, string> = {};

  beforeAll(async () => {
    t = await createTestApp({ features: [SellersModule] });
    await t.reset();
    t.app.get(DomainEvents).on('seller.status_changed', (p) => {
      statusEvents.push(p);
    });
    const a = await userClient(t.app, t.prisma, ['ADMIN']);
    admin = a.client;
    adminId = a.user.id;
    finance = (await userClient(t.app, t.prisma, ['FINANCE'])).client;
    const u = await userClient(t.app, t.prisma, ['CUSTOMER']);
    applicant = u.client;
    applicantUserId = u.user.id;
  });
  afterAll(async () => t.close());

  // ── registration ───────────────────────────────────────────────────────
  describe('POST /seller/register', () => {
    it('requires a seller account for /seller/me before registering', async () => {
      await applicant.get('/api/v1/seller/me').expect(403);
    });

    it('validates input', async () => {
      const bad = await applicant.post('/api/v1/seller/register', registrationBody({ pan: 'NOTAPAN', bank: { accountHolder: 'R', accountNumber: '12', ifsc: 'x', bankName: 'H' } })).expect(400);
      expect(bad.body.code).toBe('VALIDATION_FAILED');
      expect(bad.body.details.map((d: { path: string }) => d.path)).toEqual(expect.arrayContaining(['pan', 'bank.accountNumber', 'bank.ifsc']));
    });

    it('creates a DRAFT seller with encrypted PAN/bank, masked copies only in the response, and the SELLER role', async () => {
      const res = await applicant.post('/api/v1/seller/register', registrationBody()).expect(201);
      sellerId = res.body.id;
      expect(res.body).toMatchObject({
        userId: applicantUserId,
        storeName: 'Sharma Electronics',
        slug: 'sharma-electronics',
        status: 'DRAFT',
        gstin: '27AAAPL1234C1Z5',
        phone: '+919876543210',
        panMasked: '••••••234F',
        bank: { accountHolder: 'Ravi Sharma', accountNumberMasked: '••••••••9012', ifsc: 'HDFC0001234', bankName: 'HDFC Bank' },
        pickupAddress: { line1: '12 MG Road', city: 'Pune', state: 'MH', pincode: '411001' },
        documents: [],
      });
      // raw secrets never leave the API
      const json = JSON.stringify(res.body);
      expect(json).not.toContain(RAW_PAN);
      expect(json).not.toContain(RAW_ACCOUNT);
      expect(res.body.panEncrypted).toBeUndefined();
      expect(res.body.bankAccountEncrypted).toBeUndefined();
      expect(res.body.checklist).toMatchObject({ canSubmit: false, missingDocuments: ['PAN', 'CANCELLED_CHEQUE', 'GSTIN_CERT'] });

      // …and are never stored in plain text
      const row = await t.prisma.seller.findUniqueOrThrow({ where: { id: sellerId } });
      expect(JSON.stringify(row)).not.toContain(RAW_PAN);
      expect(JSON.stringify(row)).not.toContain(RAW_ACCOUNT);
      const crypto = t.app.get(CryptoService);
      expect(crypto.decrypt(row.panEncrypted)).toBe(RAW_PAN);
      expect(crypto.decrypt(row.bankAccountEncrypted)).toBe(RAW_ACCOUNT);
      const audits = await t.prisma.auditLog.findMany({ where: { entityId: sellerId } });
      expect(audits.map((a) => a.action)).toContain('seller.register');
      expect(JSON.stringify(audits)).not.toContain(RAW_PAN);
      expect(JSON.stringify(audits)).not.toContain(RAW_ACCOUNT);

      // role granted and the cached auth context refreshed
      const me = await applicant.get('/api/v1/auth/me').expect(200);
      expect(me.body.roles).toContain('SELLER');
      expect(me.body.seller).toMatchObject({ id: sellerId, status: 'DRAFT' });
    });

    it('allows one seller per user (409 SELLER_EXISTS) and unique GSTINs (409)', async () => {
      const again = await applicant.post('/api/v1/seller/register', registrationBody({ gstin: null })).expect(409);
      expect(again.body.code).toBe('SELLER_EXISTS');
      const other = (await userClient(t.app, t.prisma)).client;
      const dupGst = await other.post('/api/v1/seller/register', registrationBody()).expect(409);
      expect(dupGst.body.code).toBe('GSTIN_TAKEN');
    });

    it('suffixes the slug when the store name is taken', async () => {
      const other = (await userClient(t.app, t.prisma)).client;
      const res = await other.post('/api/v1/seller/register', registrationBody({ gstin: null })).expect(201);
      expect(res.body.slug).toBe('sharma-electronics-2');
      expect(res.body.checklist.missingDocuments).toEqual(['PAN', 'CANCELLED_CHEQUE']);
    });

    it('unapproved sellers can use onboarding routes but not the seller dashboard', async () => {
      const me = await applicant.get('/api/v1/seller/me').expect(200);
      expect(me.body).toMatchObject({ id: sellerId, status: 'DRAFT', rejectionReason: null });
      const dash = await applicant.get('/api/v1/seller/dashboard').expect(403);
      expect(dash.body.code).toBe('SELLER_NOT_APPROVED');
    });
  });

  // ── profile & bank ─────────────────────────────────────────────────────
  describe('profile and bank details', () => {
    it('PATCH /seller/profile updates profile fields without touching the slug', async () => {
      const res = await applicant
        .patch('/api/v1/seller/profile', { storeName: 'Sharma Digital', supportPhone: '9811111111', returnPolicy: '7-day replacement' })
        .expect(200);
      expect(res.body).toMatchObject({ storeName: 'Sharma Digital', slug: 'sharma-electronics', supportPhone: '+919811111111', returnPolicy: '7-day replacement' });
      const me = await applicant.get('/api/v1/auth/me').expect(200);
      expect(me.body.seller.storeName).toBe('Sharma Digital');
      expect(await t.prisma.auditLog.count({ where: { action: 'seller.profile_update', entityId: sellerId } })).toBe(1);
    });

    it('PATCH /seller/bank re-encrypts while DRAFT', async () => {
      const res = await applicant
        .patch('/api/v1/seller/bank', { accountHolder: 'Ravi Sharma', accountNumber: '998877665544', ifsc: 'ICIC0004321', bankName: 'ICICI Bank' })
        .expect(200);
      expect(res.body.bank).toEqual({ accountHolder: 'Ravi Sharma', accountNumberMasked: '••••••••5544', ifsc: 'ICIC0004321', bankName: 'ICICI Bank' });
      expect(JSON.stringify(res.body)).not.toContain('998877665544');
      const row = await t.prisma.seller.findUniqueOrThrow({ where: { id: sellerId } });
      expect(t.app.get(CryptoService).decrypt(row.bankAccountEncrypted)).toBe('998877665544');
      const audit = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'seller.bank_update', entityId: sellerId } });
      expect(JSON.stringify(audit)).not.toContain('998877665544');
    });
  });

  // ── KYC documents ──────────────────────────────────────────────────────
  describe('KYC documents', () => {
    it('accepts a file uploaded through POST /uploads/kyc', async () => {
      const up = await t
        .http()
        .post('/api/v1/uploads/kyc')
        .set('Authorization', `Bearer ${applicant.token}`)
        .attach('file', pdfBytes(), { filename: 'pan card.pdf', contentType: 'application/pdf' })
        .expect(201);
      expect(up.body.key.startsWith(`kyc/${sellerId}/`)).toBe(true);
      const res = await applicant
        .post('/api/v1/seller/documents', { type: 'PAN', key: up.body.key, fileName: up.body.fileName, mimeType: up.body.mimeType, sizeBytes: up.body.sizeBytes })
        .expect(201);
      expect(res.body).toMatchObject({ type: 'PAN', status: 'PENDING', mimeType: 'application/pdf', fileName: 'pan_card.pdf' });
      expect(res.body.fileKey).toBeUndefined();
      docIds.PAN = res.body.id;
    });

    it('rejects keys outside kyc/<own sellerId>/, missing files and duplicates', async () => {
      const otherSeller = await t.prisma.seller.findFirstOrThrow({ where: { id: { not: sellerId } } });
      const foreignKey = await putKycFile(t.app, otherSeller.id);
      const body = (key: string) => ({ type: 'CANCELLED_CHEQUE', key, fileName: 'cheque.pdf', mimeType: 'application/pdf', sizeBytes: 100 });

      const foreign = await applicant.post('/api/v1/seller/documents', body(foreignKey)).expect(400);
      expect(foreign.body.code).toBe('INVALID_DOCUMENT_KEY');
      const traversal = await applicant.post('/api/v1/seller/documents', body(`kyc/${sellerId}/../${otherSeller.id}/x.pdf`)).expect(400);
      expect(traversal.body.code).toBe('INVALID_DOCUMENT_KEY');
      const publicKey = await applicant.post('/api/v1/seller/documents', body(`products/${sellerId}/x.pdf`)).expect(400);
      expect(publicKey.body.code).toBe('INVALID_DOCUMENT_KEY');
      const missing = await applicant.post('/api/v1/seller/documents', body(`kyc/${sellerId}/does-not-exist.pdf`)).expect(400);
      expect(missing.body.code).toBe('INVALID_DOCUMENT_KEY');

      const key = await putKycFile(t.app, sellerId);
      const ok = await applicant.post('/api/v1/seller/documents', body(key)).expect(201);
      docIds.CANCELLED_CHEQUE = ok.body.id;
      const dup = await applicant.post('/api/v1/seller/documents', { ...body(key), type: 'OTHER' }).expect(409);
      expect(dup.body.code).toBe('DOCUMENT_EXISTS');
      expect(await t.prisma.sellerDocument.count({ where: { sellerId } })).toBe(2);
    });

    it('DELETE /seller/documents/:id removes own documents (and the file); others are 404', async () => {
      const key = await putKycFile(t.app, sellerId);
      const doc = await applicant.post('/api/v1/seller/documents', { type: 'OTHER', key, fileName: 'x.pdf', mimeType: 'application/pdf', sizeBytes: 10 }).expect(201);
      const stranger = await userClient(t.app, t.prisma);
      await stranger.client.delete(`/api/v1/seller/documents/${doc.body.id}`).expect(403); // not a seller at all
      const otherSeller = await t.prisma.seller.findFirstOrThrow({ where: { id: { not: sellerId } }, include: { user: true } });
      const otherClient = await loginBearer(t.app, otherSeller.user.email!);
      await otherClient.delete(`/api/v1/seller/documents/${doc.body.id}`).expect(404);

      await applicant.delete(`/api/v1/seller/documents/${doc.body.id}`).expect(204);
      expect(await t.prisma.sellerDocument.count({ where: { id: doc.body.id } })).toBe(0);
      await expect(t.app.get(StorageService).get(key, 'private')).rejects.toThrow();
    });
  });

  // ── submission ─────────────────────────────────────────────────────────
  describe('POST /seller/submit', () => {
    it('requires the mandatory documents (GSTIN certificate because a GSTIN was declared)', async () => {
      const res = await applicant.post('/api/v1/seller/submit').expect(422);
      expect(res.body.code).toBe('KYC_DOCUMENTS_MISSING');
      expect(res.body.details).toEqual({ missing: ['GSTIN_CERT'] });
    });

    it('moves to PENDING_REVIEW, notifies admins and emits seller.status_changed', async () => {
      const key = await putKycFile(t.app, sellerId);
      const gst = await applicant.post('/api/v1/seller/documents', { type: 'GSTIN_CERT', key, fileName: 'gst.pdf', mimeType: 'application/pdf', sizeBytes: 10 }).expect(201);
      docIds.GSTIN_CERT = gst.body.id;
      const me = await applicant.get('/api/v1/seller/me').expect(200);
      expect(me.body.checklist.canSubmit).toBe(true);

      statusEvents.length = 0;
      const res = await applicant.post('/api/v1/seller/submit').expect(200);
      expect(res.body.status).toBe('PENDING_REVIEW');
      expect(res.body.checklist.items.find((i: { key: string }) => i.key === 'SUBMITTED').done).toBe(true);
      expect(statusEvents).toEqual([{ sellerId, userId: applicantUserId, status: 'PENDING_REVIEW' }]);
      const adminNote = await t.prisma.notification.findFirst({ where: { userId: adminId, type: 'SELLER' } });
      expect(adminNote?.title).toBe('Seller KYC awaiting review');
      // finance has sellers.read only — not notified
      expect(await t.prisma.notification.count({ where: { userId: finance.userId } })).toBe(0);
      expect((await applicant.get('/api/v1/auth/me').expect(200)).body.seller.status).toBe('PENDING_REVIEW');
    });

    it('locks bank changes and re-submission while under review', async () => {
      const bank = await applicant
        .patch('/api/v1/seller/bank', { accountHolder: 'Ravi Sharma', accountNumber: '111122223333', ifsc: 'HDFC0001234', bankName: 'HDFC Bank' })
        .expect(409);
      expect(bank.body.code).toBe('BANK_CHANGE_LOCKED');
      const again = await applicant.post('/api/v1/seller/submit').expect(409);
      expect(again.body.code).toBe('INVALID_SELLER_STATUS');
      // profile edits stay allowed
      await applicant.patch('/api/v1/seller/profile', { description: 'Updated while in review' }).expect(200);
    });
  });

  // ── admin review ───────────────────────────────────────────────────────
  describe('admin seller management', () => {
    it('lists and filters sellers (sellers.read) with product counts and GMV', async () => {
      const customer = (await userClient(t.app, t.prisma)).client;
      await customer.get('/api/v1/admin/sellers').expect(403);
      const res = await finance.get('/api/v1/admin/sellers?status=PENDING_REVIEW').expect(200);
      expect(res.body.total).toBe(1);
      expect(res.body.items[0]).toMatchObject({ id: sellerId, status: 'PENDING_REVIEW', productCount: 0, activeProductCount: 0, gmvPaise: 0 });
      const search = await finance.get('/api/v1/admin/sellers?search=sharma%20digital').expect(200);
      expect(search.body.items.map((s: { id: string }) => s.id)).toEqual([sellerId]);
      // a text search with a stray digit must not match every phone number containing that digit
      const noisy = await finance.get('/api/v1/admin/sellers?search=Digital%200').expect(200);
      expect(noisy.body.total).toBe(0);
      const byPhone = await finance.get('/api/v1/admin/sellers?search=98765%2043210').expect(200);
      expect(byPhone.body.items.map((s: { id: string }) => s.id)).toContain(sellerId);
      const bad = await finance.get('/api/v1/admin/sellers?status=NOPE').expect(400);
      expect(bad.body.code).toBe('VALIDATION_FAILED');
    });

    it('GET /admin/sellers/:id returns masked PAN/bank, documents and stats', async () => {
      const res = await finance.get(`/api/v1/admin/sellers/${sellerId}`).expect(200);
      expect(res.body).toMatchObject({ id: sellerId, panMasked: '••••••234F', user: { id: applicantUserId } });
      expect(res.body.documents).toHaveLength(3);
      expect(res.body.stats).toMatchObject({ productCount: 0, orderCount: 0, gmvPaise: 0, openReturns: 0, payoutsPaidPaise: 0 });
      const json = JSON.stringify(res.body);
      expect(json).not.toContain(RAW_PAN);
      expect(json).not.toContain('998877665544');
      expect(json).not.toContain('kyc/');
      await finance.get('/api/v1/admin/sellers/doesnotexist').expect(404);
    });

    it('issues short-lived signed document URLs and audit-logs every view', async () => {
      const res = await finance.get(`/api/v1/admin/sellers/${sellerId}/documents/${docIds.PAN}/url`).expect(200);
      expect(res.headers['cache-control']).toContain('no-store');
      expect(res.body).toMatchObject({ mimeType: 'application/pdf' });
      expect(new Date(res.body.expiresAt).getTime()).toBeGreaterThan(Date.now());
      expect(new Date(res.body.expiresAt).getTime()).toBeLessThanOrEqual(Date.now() + 301_000);
      const url = new URL(res.body.url);
      const file = await t.http().get(`${url.pathname}${url.search}`).expect(200);
      expect(file.headers['content-type']).toBe('application/pdf');
      const audit = await t.prisma.auditLog.findFirst({ where: { action: 'seller.document_view', entityId: docIds.PAN } });
      expect(audit?.actorId).toBe(finance.userId);
      // a document of another seller via this seller's path is 404
      const other = await t.prisma.seller.findFirstOrThrow({ where: { id: { not: sellerId } } });
      await finance.get(`/api/v1/admin/sellers/${other.id}/documents/${docIds.PAN}/url`).expect(404);
    });

    it('cannot approve until every mandatory document is APPROVED', async () => {
      await finance.post(`/api/v1/admin/sellers/${sellerId}/approve`).expect(403); // sellers.manage required
      const res = await admin.post(`/api/v1/admin/sellers/${sellerId}/approve`).expect(422);
      expect(res.body.code).toBe('KYC_DOCUMENTS_NOT_APPROVED');
      expect(res.body.details.pending).toEqual(['PAN', 'CANCELLED_CHEQUE', 'GSTIN_CERT']);
    });

    it('reviews documents (rejection needs a note) and notifies the seller', async () => {
      const noNote = await admin.post(`/api/v1/admin/sellers/${sellerId}/documents/${docIds.PAN}/review`, { status: 'REJECTED' }).expect(400);
      expect(noNote.body.code).toBe('VALIDATION_FAILED');
      const rej = await admin.post(`/api/v1/admin/sellers/${sellerId}/documents/${docIds.PAN}/review`, { status: 'REJECTED', note: 'Image is blurry' }).expect(200);
      expect(rej.body).toMatchObject({ status: 'REJECTED', reviewNote: 'Image is blurry' });
      const note = await t.prisma.notification.findFirst({ where: { userId: applicantUserId, title: 'KYC document rejected' } });
      expect(note?.body).toContain('Image is blurry');
      expect(t.mail.outbox.some((m) => m.subject.startsWith('KYC document rejected'))).toBe(true);

      for (const type of ['PAN', 'CANCELLED_CHEQUE'] as const) {
        const res = await admin.post(`/api/v1/admin/sellers/${sellerId}/documents/${docIds[type]}/review`, { status: 'APPROVED' }).expect(200);
        expect(res.body.status).toBe('APPROVED');
      }
      const stillPending = await admin.post(`/api/v1/admin/sellers/${sellerId}/approve`).expect(422);
      expect(stillPending.body.details.pending).toEqual(['GSTIN_CERT']);
      await admin.post(`/api/v1/admin/sellers/${sellerId}/documents/${docIds.GSTIN_CERT}/review`, { status: 'APPROVED', note: 'Verified on GST portal' }).expect(200);
      expect(await t.prisma.auditLog.count({ where: { action: 'seller.document_review' } })).toBe(4);
    });

    it('approves: APPROVED with approvedAt/approvedById, event + notification, seller panel unlocked', async () => {
      statusEvents.length = 0;
      t.mail.outbox.length = 0;
      const res = await admin.post(`/api/v1/admin/sellers/${sellerId}/approve`).expect(200);
      expect(res.body).toMatchObject({ status: 'APPROVED', approvedById: adminId, rejectionReason: null });
      expect(res.body.approvedAt).toBeTruthy();
      expect(statusEvents).toEqual([{ sellerId, userId: applicantUserId, status: 'APPROVED' }]);
      expect(await t.prisma.notification.count({ where: { userId: applicantUserId, title: { startsWith: 'Your seller account is approved' } } })).toBe(1);
      expect(t.mail.outbox.some((m) => m.subject.startsWith('Your seller account is approved'))).toBe(true);
      expect(await t.prisma.auditLog.count({ where: { action: 'seller.approve', entityId: sellerId, actorId: adminId } })).toBe(1);
      await applicant.get('/api/v1/seller/dashboard').expect(200);
      // only from PENDING_REVIEW
      const again = await admin.post(`/api/v1/admin/sellers/${sellerId}/approve`).expect(409);
      expect(again.body.code).toBe('INVALID_SELLER_STATUS');
    });

    it('locks KYC documents after approval', async () => {
      const res = await applicant.delete(`/api/v1/seller/documents/${docIds.PAN}`).expect(409);
      expect(res.body.code).toBe('DOCUMENT_LOCKED');
    });

    it('reveals PAN / bank account only with sellers.manage, audit-logged', async () => {
      await finance.post(`/api/v1/admin/sellers/${sellerId}/reveal`, { field: 'pan' }).expect(403);
      const bad = await admin.post(`/api/v1/admin/sellers/${sellerId}/reveal`, { field: 'password' }).expect(400);
      expect(bad.body.code).toBe('VALIDATION_FAILED');
      const pan = await admin.post(`/api/v1/admin/sellers/${sellerId}/reveal`, { field: 'pan', reason: 'KYC verification' }).expect(200);
      expect(pan.body).toEqual({ field: 'pan', value: RAW_PAN });
      expect(pan.headers['cache-control']).toContain('no-store');
      const bank = await admin.post(`/api/v1/admin/sellers/${sellerId}/reveal`, { field: 'bankAccount' }).expect(200);
      expect(bank.body.value).toBe('998877665544');
      const audits = await t.prisma.auditLog.findMany({ where: { action: 'seller.reveal', entityId: sellerId }, orderBy: { createdAt: 'asc' } });
      expect(audits.map((a) => (a.after as { field: string }).field)).toEqual(['pan', 'bankAccount']);
      expect(audits.every((a) => a.actorId === adminId)).toBe(true);
      expect(JSON.stringify(audits)).not.toContain(RAW_PAN);
    });

    it('suspend hides the seller’s products (publicProductWhere) and blocks the seller panel; reinstate restores both', async () => {
      const { product } = await createProduct(t.prisma, sellerId);
      const visible = () => t.prisma.product.count({ where: { ...publicProductWhere, id: product.id } });
      expect(await visible()).toBe(1);

      const noReason = await admin.post(`/api/v1/admin/sellers/${sellerId}/suspend`, {}).expect(400);
      expect(noReason.body.code).toBe('VALIDATION_FAILED');
      statusEvents.length = 0;
      const res = await admin.post(`/api/v1/admin/sellers/${sellerId}/suspend`, { reason: 'Repeated counterfeit complaints' }).expect(200);
      expect(res.body).toMatchObject({ status: 'SUSPENDED', rejectionReason: 'Repeated counterfeit complaints' });
      expect(res.body.suspendedAt).toBeTruthy();
      expect(statusEvents).toEqual([{ sellerId, userId: applicantUserId, status: 'SUSPENDED' }]);
      expect(await visible()).toBe(0);
      const blocked = await applicant.get('/api/v1/seller/dashboard').expect(403);
      expect(blocked.body.code).toBe('SELLER_NOT_APPROVED');
      const me = await applicant.get('/api/v1/seller/me').expect(200);
      expect(me.body).toMatchObject({ status: 'SUSPENDED', rejectionReason: 'Repeated counterfeit complaints' });
      expect(await t.prisma.notification.count({ where: { userId: applicantUserId, title: 'Your seller account is suspended' } })).toBe(1);
      // suspend only from APPROVED; reinstate only from SUSPENDED
      expect((await admin.post(`/api/v1/admin/sellers/${sellerId}/suspend`, { reason: 'again' }).expect(409)).body.code).toBe('INVALID_SELLER_STATUS');

      const back = await admin.post(`/api/v1/admin/sellers/${sellerId}/reinstate`).expect(200);
      expect(back.body).toMatchObject({ status: 'APPROVED', suspendedAt: null, rejectionReason: null });
      expect(await visible()).toBe(1);
      await applicant.get('/api/v1/seller/dashboard').expect(200);
      expect((await admin.post(`/api/v1/admin/sellers/${sellerId}/reinstate`).expect(409)).body.code).toBe('INVALID_SELLER_STATUS');
      const actions = (await t.prisma.auditLog.findMany({ where: { entityId: sellerId, action: { in: ['seller.suspend', 'seller.reinstate'] } } })).map((a) => a.action);
      expect(actions.sort()).toEqual(['seller.reinstate', 'seller.suspend']);
    });

    it('PATCH /admin/sellers/:id/bank: finance-verified change with a mandatory note, audit-logged, seller notified', async () => {
      const noNote = await admin
        .patch(`/api/v1/admin/sellers/${sellerId}/bank`, { accountHolder: 'Ravi Sharma', accountNumber: '555566667777', ifsc: 'SBIN0001111', bankName: 'SBI' })
        .expect(400);
      expect(noNote.body.code).toBe('VALIDATION_FAILED');
      const res = await admin
        .patch(`/api/v1/admin/sellers/${sellerId}/bank`, {
          accountHolder: 'Ravi Sharma',
          accountNumber: '555566667777',
          ifsc: 'SBIN0001111',
          bankName: 'SBI',
          note: 'Cancelled cheque verified on call',
        })
        .expect(200);
      expect(res.body.bank).toEqual({ accountHolder: 'Ravi Sharma', accountNumberMasked: '••••••••7777', ifsc: 'SBIN0001111', bankName: 'SBI' });
      const row = await t.prisma.seller.findUniqueOrThrow({ where: { id: sellerId } });
      expect(t.app.get(CryptoService).decrypt(row.bankAccountEncrypted)).toBe('555566667777');
      const audit = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'seller.bank_update_admin', entityId: sellerId } });
      expect(audit.actorId).toBe(adminId);
      expect(JSON.stringify(audit)).not.toContain('555566667777');
      expect(await t.prisma.notification.count({ where: { userId: applicantUserId, title: 'Your payout bank account was changed' } })).toBe(1);
    });
  });

  describe('rejection and re-submission', () => {
    it('reject → REJECTED with reason; the seller can fix bank details and resubmit', async () => {
      const u = await userClient(t.app, t.prisma);
      const reg = await u.client.post('/api/v1/seller/register', registrationBody({ storeName: 'Kumar Fashions', gstin: null })).expect(201);
      const id = reg.body.id as string;
      for (const type of ['PAN', 'CANCELLED_CHEQUE']) {
        const key = await putKycFile(t.app, id);
        await u.client.post('/api/v1/seller/documents', { type, key, fileName: `${type}.pdf`, mimeType: 'application/pdf', sizeBytes: 10 }).expect(201);
      }
      await u.client.post('/api/v1/seller/submit').expect(200);
      // rejection only from PENDING_REVIEW, reason required
      expect((await admin.post(`/api/v1/admin/sellers/${id}/reject`, {}).expect(400)).body.code).toBe('VALIDATION_FAILED');
      statusEvents.length = 0;
      const rej = await admin.post(`/api/v1/admin/sellers/${id}/reject`, { reason: 'Bank account name does not match PAN' }).expect(200);
      expect(rej.body).toMatchObject({ status: 'REJECTED', rejectionReason: 'Bank account name does not match PAN' });
      expect(statusEvents).toEqual([{ sellerId: id, userId: u.user.id, status: 'REJECTED' }]);
      expect(t.mail.outbox.some((m) => m.to === u.user.email && m.text.includes('Bank account name does not match PAN'))).toBe(true);
      expect((await admin.post(`/api/v1/admin/sellers/${id}/reject`, { reason: 'again please' }).expect(409)).body.code).toBe('INVALID_SELLER_STATUS');

      const me = await u.client.get('/api/v1/seller/me').expect(200);
      expect(me.body).toMatchObject({ status: 'REJECTED', rejectionReason: 'Bank account name does not match PAN' });
      expect(me.body.checklist.canSubmit).toBe(true);
      await u.client.patch('/api/v1/seller/bank', { accountHolder: 'Kumar Fashions', accountNumber: '444455556666', ifsc: 'HDFC0001234', bankName: 'HDFC Bank' }).expect(200);
      const again = await u.client.post('/api/v1/seller/submit').expect(200);
      expect(again.body).toMatchObject({ status: 'PENDING_REVIEW', rejectionReason: null });
    });
  });
});
