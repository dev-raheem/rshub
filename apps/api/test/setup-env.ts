import { resolveTestEnv } from './env-resolve.js';

// E2E tests: isolated test database + Redis DB, no external integrations.
const { databaseUrl, redisUrl } = resolveTestEnv();
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = databaseUrl;
process.env.REDIS_URL = redisUrl;
process.env.REDIS_KEY_PREFIX = 'rshub-test:';
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_LOCAL_DIR = './storage-test';
process.env.API_PUBLIC_URL = 'http://localhost:4000';
process.env.WEB_URL = 'http://localhost:3000';
process.env.DATA_ENCRYPTION_KEY ??= Buffer.alloc(32, 9).toString('base64');
process.env.APP_SECRET ??= 'e2e-test-secret-e2e-test-secret-e2e-test-secret';
// Integration credentials are blanked so tests never call real providers.
for (const k of [
  'SMTP_HOST', 'MSG91_AUTH_KEY', 'MSG91_OTP_TEMPLATE_ID', 'FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY',
  'SHIPROCKET_EMAIL', 'SHIPROCKET_PASSWORD', 'ANTHROPIC_API_KEY', 'SENTRY_DSN',
]) {
  process.env[k] = '';
}
// Razorpay uses deterministic TEST credentials; tests mock the HTTP layer and sign with this secret.
process.env.RAZORPAY_KEY_ID = 'rzp_test_e2e';
process.env.RAZORPAY_KEY_SECRET = 'e2e_razorpay_secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'e2e_webhook_secret';
process.env.SHIPPING_PROVIDER = 'MANUAL';
