import { StorageService } from '../src/common/storage/storage.service.js';
import { createTestApp, type TestApp } from './helpers/app.js';

describe('HTTP hardening (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
    await t.reset();
  });
  afterAll(async () => t.close());

  it('rejects HTML-form bodies (cross-site form posts / login CSRF) with 415 in the API error shape', async () => {
    const res = await t
      .http()
      .post('/api/v1/auth/login')
      .set('Origin', 'https://evil.example')
      .type('form')
      .send('identifier=someone%40example.com&password=whatever')
      .expect(415);
    expect(res.body).toMatchObject({ statusCode: 415, code: 'UNSUPPORTED_MEDIA_TYPE', requestId: expect.any(String) });
    // JSON bodies are still parsed and validated normally
    const json = await t.http().post('/api/v1/auth/login').send({ identifier: 'nobody@example.com', password: 'Wrong-password-1' });
    expect(json.status).not.toBe(415);
  });

  it('API JSON responses are not cacheable by browsers or shared caches', async () => {
    const res = await t.http().get('/api/v1/settings/public').expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('serves public media with nosniff + a sandbox CSP, and answers misses with a JSON 404', async () => {
    const storage = t.app.get(StorageService);
    const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
    const stored = await storage.put('test/hardening-pixel.png', png, 'image/png', 'public');
    const path = new URL(stored.url!).pathname;

    const hit = await t.http().get(path).expect(200);
    expect(hit.headers['x-content-type-options']).toBe('nosniff');
    expect(hit.headers['content-security-policy']).toContain('sandbox');
    expect(hit.headers['cache-control']).toContain('immutable');

    const miss = await t.http().get('/media/test/does-not-exist.png').expect(404);
    expect(miss.headers['content-type']).toContain('application/json');
    expect(miss.body).toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });

    await storage.delete('test/hardening-pixel.png', 'public');
  });
});
