import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

/**
 * Loads `.env` from the repo root (shared) and then `apps/api/.env` (optional override).
 * Existing process env always wins, so tests/CI/hosting can inject values directly.
 */
export function loadEnvFiles(): void {
  const here = import.meta.dirname; // src/config or dist/config
  const candidates = [resolve(here, '../../../../.env'), resolve(here, '../../.env')];
  const existing = candidates.filter((p) => existsSync(p));
  if (existing.length) loadDotenv({ path: existing, quiet: true });
}

const bool = (def: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? def : ['true', '1', 'yes', 'on'].includes(v.toLowerCase())));

const optionalStr = z
  .string()
  .optional()
  .transform((v) => (v ?? '').trim());

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().default(4000),
  /** Interface to bind. Unset = all interfaces; 127.0.0.1 when only a local tunnel/proxy may reach the API. */
  API_HOST: optionalStr,
  API_PUBLIC_URL: z.string().default('http://localhost:4000'),
  WEB_URL: z.string().default('http://localhost:3000'),
  CORS_ORIGINS: optionalStr,
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string().min(1, 'REDIS_URL is required'),
  REDIS_KEY_PREFIX: z.string().default('rshub:'),
  DATA_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'DATA_ENCRYPTION_KEY must be 32 bytes, base64 encoded (openssl rand -base64 32)'),
  APP_SECRET: z.string().min(32, 'APP_SECRET must be at least 32 characters'),
  COOKIE_DOMAIN: optionalStr,
  TRUST_PROXY: z.coerce.number().int().min(0).default(1),
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug', 'verbose']).default('info'),
  THROTTLE_IN_TEST: bool(false),

  RAZORPAY_KEY_ID: optionalStr,
  RAZORPAY_KEY_SECRET: optionalStr,
  RAZORPAY_WEBHOOK_SECRET: optionalStr,
  RAZORPAY_API_BASE: z.string().default('https://api.razorpay.com/v1'),

  /** local disk | S3-compatible (AWS S3, R2, MinIO) | Netlify Blobs (on Netlify; configured automatically). */
  STORAGE_DRIVER: z.enum(['local', 's3', 'netlify-blobs']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./storage'),
  S3_ENDPOINT: optionalStr,
  S3_REGION: z.string().default('ap-south-1'),
  S3_BUCKET_PUBLIC: optionalStr,
  S3_BUCKET_PRIVATE: optionalStr,
  S3_ACCESS_KEY_ID: optionalStr,
  S3_SECRET_ACCESS_KEY: optionalStr,
  S3_PUBLIC_BASE_URL: optionalStr,
  S3_FORCE_PATH_STYLE: bool(false),

  SMTP_HOST: optionalStr,
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_SECURE: bool(false),
  SMTP_USER: optionalStr,
  SMTP_PASS: optionalStr,
  MAIL_FROM: z.string().default('RSHUB <no-reply@rshub.in>'),

  MSG91_AUTH_KEY: optionalStr,
  MSG91_OTP_TEMPLATE_ID: optionalStr,
  MSG91_SENDER_ID: optionalStr,

  FIREBASE_PROJECT_ID: optionalStr,
  FIREBASE_CLIENT_EMAIL: optionalStr,
  FIREBASE_PRIVATE_KEY: optionalStr,

  SHIPPING_PROVIDER: z.enum(['MANUAL', 'SHIPROCKET']).default('MANUAL'),
  SHIPROCKET_EMAIL: optionalStr,
  SHIPROCKET_PASSWORD: optionalStr,
  SHIPROCKET_PICKUP_LOCATION: z.string().default('Primary'),
  SHIPROCKET_WEBHOOK_TOKEN: optionalStr,
  SHIPROCKET_API_BASE: z.string().default('https://apiv2.shiprocket.in/v1/external'),

  AI_PROVIDER: z.enum(['anthropic', 'none']).default('anthropic'),
  ANTHROPIC_API_KEY: optionalStr,
  AI_MODEL: z.string().default('claude-sonnet-5-5'),
  AI_MODEL_FAST: z.string().default('claude-haiku-5-5'),

  SENTRY_DSN: optionalStr,
  /** Shared secret for POST /api/v1/internal/jobs (scheduled function on hosts without in-process cron). */
  JOBS_SECRET: optionalStr,
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // Container hosts (Render, Cloud Run, Cloudflare Containers…) tell the app which port to bind via PORT.
  const result = envSchema.safeParse({
    ...source,
    API_PORT: source.API_PORT || source.PORT,
    // Netlify Database injects NETLIFY_DB_URL (production or preview branch).
    DATABASE_URL: source.DATABASE_URL || source.NETLIFY_DB_URL,
  });
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  • ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${lines}\nSee .env.example for documentation.`);
  }
  return result.data;
}
