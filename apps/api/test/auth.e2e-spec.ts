import { CookieClient, parseCookies } from './helpers/clients.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createUser, loginBearer, TEST_PASSWORD, userClient } from './helpers/factories.js';

describe('Auth, sessions, CSRF & RBAC (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({ features: [] });
    await t.reset();
  });
  afterAll(async () => t.close());

  it('GET /health reports db + redis up', async () => {
    const res = await t.http().get('/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', db: 'up', redis: 'up' });
  });

  it('registers (web): sets httpOnly session + CSRF cookies, never returns the token', async () => {
    const res = await t.http().post('/api/v1/auth/register').send({ name: 'Asha Verma', email: 'Asha@Example.com', password: 'Secret123' }).expect(201);
    expect(res.body.user).toMatchObject({ name: 'Asha Verma', email: 'asha@example.com', emailVerified: false, roles: ['CUSTOMER'] });
    expect(res.body.token).toBeUndefined();
    const raw = res.headers['set-cookie'] as unknown as string[];
    expect(raw.find((c) => c.startsWith('rshub_sid='))).toMatch(/HttpOnly/i);
    expect(raw.find((c) => c.startsWith('rshub_csrf='))).not.toMatch(/HttpOnly/i);
    const user = await t.prisma.user.findUniqueOrThrow({ where: { email: 'asha@example.com' } });
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    // verification email captured
    expect(t.mail.outbox.at(-1)?.to).toBe('asha@example.com');
  });

  it('rejects duplicate email with EMAIL_TAKEN and invalid input with VALIDATION_FAILED details', async () => {
    const dup = await t.http().post('/api/v1/auth/register').send({ name: 'Asha', email: 'asha@example.com', password: 'Secret123' }).expect(409);
    expect(dup.body.code).toBe('EMAIL_TAKEN');
    const bad = await t.http().post('/api/v1/auth/register').send({ name: 'A', email: 'nope', password: 'short' }).expect(400);
    expect(bad.body.code).toBe('VALIDATION_FAILED');
    expect(Array.isArray(bad.body.details)).toBe(true);
    expect(bad.body.details.map((d: { path: string }) => d.path)).toEqual(expect.arrayContaining(['email', 'password']));
    expect(bad.body.requestId).toBeTruthy();
  });

  it('mobile login returns a bearer token that authenticates /auth/me', async () => {
    const res = await t.http().post('/api/v1/auth/login').set('X-Client', 'mobile').send({ identifier: 'asha@example.com', password: 'Secret123' }).expect(200);
    expect(res.body.token).toBeTruthy();
    expect(res.headers['set-cookie']).toBeUndefined();
    const me = await t.http().get('/api/v1/auth/me').set('Authorization', `Bearer ${res.body.token}`).expect(200);
    expect(me.body.email).toBe('asha@example.com');
    // the raw token is never stored
    const stored = await t.prisma.session.findMany({ where: { userId: me.body.id } });
    expect(stored.every((s) => s.tokenHash !== res.body.token && s.tokenHash.length === 64)).toBe(true);
  });

  it('enforces CSRF double-submit on cookie sessions only', async () => {
    const login = await t.http().post('/api/v1/auth/login').send({ identifier: 'asha@example.com', password: 'Secret123' }).expect(200);
    const { cookies, values } = parseCookies(login.headers['set-cookie'] as unknown as string[]);
    const client = new CookieClient(t.app, cookies, values.rshub_csrf!);
    const noCsrf = await client.post('/api/v1/me/addresses', {}, { csrf: false }).expect(403);
    expect(noCsrf.body.code).toBe('CSRF_FAILED');
    const created = await client.post('/api/v1/me/addresses', {
      name: 'Asha Verma', phone: '9876543210', line1: '12 MG Road', city: 'Pune', state: 'MH', pincode: '411001',
    }).expect(201);
    expect(created.body).toMatchObject({ phone: '+919876543210', isDefault: true });
  });

  it('locks the account after 5 failed logins', async () => {
    const u = await createUser(t.prisma, { email: 'lock@test.rshub' });
    for (let i = 0; i < 5; i++) {
      const r = await t.http().post('/api/v1/auth/login').send({ identifier: u.email, password: 'wrong-password1' });
      expect(r.status).toBe(422);
    }
    const locked = await t.http().post('/api/v1/auth/login').send({ identifier: u.email, password: TEST_PASSWORD }).expect(429);
    expect(locked.body.code).toBe('ACCOUNT_LOCKED');
  });

  it('OTP login: cooldown, NAME_REQUIRED for new numbers, attempt limit, account creation', async () => {
    await t.http().post('/api/v1/auth/otp/request').send({ phone: '9123456789', purpose: 'LOGIN' }).expect(200);
    const cooldown = await t.http().post('/api/v1/auth/otp/request').send({ phone: '9123456789', purpose: 'LOGIN' }).expect(429);
    expect(cooldown.body.code).toBe('OTP_COOLDOWN');
    const code = t.sms.outbox.at(-1)!.code;
    expect(t.sms.outbox.at(-1)!.phone).toBe('+919123456789');

    const wrong = await t.http().post('/api/v1/auth/otp/verify').send({ phone: '9123456789', code: code === '000000' ? '111111' : '000000', purpose: 'LOGIN' }).expect(422);
    expect(wrong.body.code).toBe('INVALID_OTP');
    const needName = await t.http().post('/api/v1/auth/otp/verify').send({ phone: '9123456789', code, purpose: 'LOGIN' }).expect(422);
    expect(needName.body.code).toBe('NAME_REQUIRED');
    const ok = await t.http().post('/api/v1/auth/otp/verify').set('X-Client', 'mobile').send({ phone: '9123456789', code, purpose: 'LOGIN', name: 'Ravi Kumar' }).expect(200);
    expect(ok.body.user).toMatchObject({ name: 'Ravi Kumar', phone: '+919123456789', phoneVerified: true });
    // code is single use
    const reuse = await t.http().post('/api/v1/auth/otp/verify').send({ phone: '9123456789', code, purpose: 'LOGIN' }).expect(422);
    expect(reuse.body.code).toBe('OTP_EXPIRED');
  });

  it('verifies email via emailed token', async () => {
    const mail = t.mail.outbox.find((m) => m.to === 'asha@example.com' && m.subject.includes('Verify'))!;
    const token = /token=([\w-]+)/.exec(mail.text)![1]!;
    await t.http().post('/api/v1/auth/email/verify').send({ token }).expect(204);
    const user = await t.prisma.user.findUniqueOrThrow({ where: { email: 'asha@example.com' } });
    expect(user.emailVerifiedAt).not.toBeNull();
    await t.http().post('/api/v1/auth/email/verify').send({ token }).expect(400);
  });

  it('password reset revokes all sessions; forgot-password does not reveal accounts', async () => {
    await t.http().post('/api/v1/auth/password/forgot').send({ email: 'nobody@test.rshub' }).expect(204);
    const client = await loginBearer(t.app, 'asha@example.com', 'Secret123');
    await t.http().post('/api/v1/auth/password/forgot').send({ email: 'asha@example.com' }).expect(204);
    const mail = t.mail.outbox.filter((m) => m.to === 'asha@example.com' && m.subject.includes('Reset')).at(-1)!;
    const token = /token=([\w-]+)/.exec(mail.text)![1]!;
    await t.http().post('/api/v1/auth/password/reset').send({ token, password: 'NewSecret456' }).expect(204);
    await client.get('/api/v1/auth/me').expect(401);
    await loginBearer(t.app, 'asha@example.com', 'NewSecret456');
  });

  it('forgot-password answers 204 even when the mail provider fails (no account enumeration)', async () => {
    const spy = vi.spyOn(t.mail, 'send').mockRejectedValueOnce(new Error('SMTP is not configured'));
    await t.http().post('/api/v1/auth/password/forgot').send({ email: 'asha@example.com' }).expect(204);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('logout revokes the session', async () => {
    const client = await loginBearer(t.app, 'asha@example.com', 'NewSecret456');
    await client.post('/api/v1/auth/logout').expect(204);
    await client.get('/api/v1/auth/me').expect(401);
  });

  it('RBAC: customers are forbidden from admin endpoints; admins with permission succeed', async () => {
    const { client: customer } = await userClient(t.app, t.prisma, ['CUSTOMER']);
    const denied = await customer.post('/api/v1/admin/notifications/broadcast', { title: 'Hello', body: 'World!', audience: 'ALL', push: false }).expect(403);
    expect(denied.body.code).toBe('FORBIDDEN');
    const { client: admin } = await userClient(t.app, t.prisma, ['ADMIN']);
    const ok = await admin.post('/api/v1/admin/notifications/broadcast', { title: 'Diwali Sale', body: 'Up to 80% off!', audience: 'ALL', push: false }).expect(201);
    expect(ok.body.sent).toBeGreaterThan(0);
    const audit = await t.prisma.auditLog.findFirst({ where: { action: 'notification.broadcast' } });
    expect(audit?.actorId).toBe(admin.userId);
    const unread = await customer.get('/api/v1/notifications/unread-count').expect(200);
    expect(unread.body.count).toBeGreaterThan(0);
  });

  it('unauthenticated requests to protected routes get 401 UNAUTHENTICATED', async () => {
    const res = await t.http().get('/api/v1/me/addresses').expect(401);
    expect(res.body.code).toBe('UNAUTHENTICATED');
    const session = await t.http().get('/api/v1/auth/session').expect(200);
    expect(session.body.user).toBeNull();
  });

  it('addresses: default handling and ownership isolation', async () => {
    const { client: a } = await userClient(t.app, t.prisma);
    const { client: b } = await userClient(t.app, t.prisma);
    const addr = { name: 'Home', phone: '9876543210', line1: '1 Street', city: 'Delhi', state: 'DL', pincode: '110001' };
    const first = (await a.post('/api/v1/me/addresses', addr).expect(201)).body;
    const second = (await a.post('/api/v1/me/addresses', { ...addr, name: 'Office', type: 'WORK', isDefault: true }).expect(201)).body;
    const list = (await a.get('/api/v1/me/addresses').expect(200)).body;
    expect(list[0].id).toBe(second.id);
    expect(list.filter((x: { isDefault: boolean }) => x.isDefault)).toHaveLength(1);
    await b.patch(`/api/v1/me/addresses/${first.id}`, { city: 'Hacked' }).expect(404);
    await a.delete(`/api/v1/me/addresses/${second.id}`).expect(204);
    const after = (await a.get('/api/v1/me/addresses').expect(200)).body;
    expect(after).toHaveLength(1);
    expect(after[0].isDefault).toBe(true);
  });
});
