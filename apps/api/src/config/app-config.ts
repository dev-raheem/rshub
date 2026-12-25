import { Injectable } from '@nestjs/common';
import { type Env, loadEnvFiles, parseEnv } from './env.js';

export interface IntegrationStatus {
  razorpay: boolean;
  razorpayWebhook: boolean;
  smtp: boolean;
  msg91: boolean;
  fcm: boolean;
  s3: boolean;
  shiprocket: boolean;
  ai: boolean;
  sentry: boolean;
}

/** Typed, validated configuration. Inject `AppConfig` anywhere; never read process.env directly. */
@Injectable()
export class AppConfig {
  readonly env: Env;

  constructor(env?: Env) {
    if (!env) loadEnvFiles();
    this.env = env ?? parseEnv();
  }

  get isProd(): boolean {
    return this.env.NODE_ENV === 'production';
  }
  get isTest(): boolean {
    return this.env.NODE_ENV === 'test';
  }
  get isDev(): boolean {
    return this.env.NODE_ENV === 'development';
  }

  /** Allowed browser origins for CORS (WEB_URL + CORS_ORIGINS). */
  get corsOrigins(): string[] {
    const extra = this.env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
    return Array.from(new Set([this.env.WEB_URL, ...extra]));
  }

  get integrations(): IntegrationStatus {
    const e = this.env;
    return {
      razorpay: !!(e.RAZORPAY_KEY_ID && e.RAZORPAY_KEY_SECRET),
      razorpayWebhook: !!e.RAZORPAY_WEBHOOK_SECRET,
      smtp: !!e.SMTP_HOST,
      msg91: !!(e.MSG91_AUTH_KEY && e.MSG91_OTP_TEMPLATE_ID),
      fcm: !!(e.FIREBASE_PROJECT_ID && e.FIREBASE_CLIENT_EMAIL && e.FIREBASE_PRIVATE_KEY),
      s3: e.STORAGE_DRIVER === 's3' && !!(e.S3_BUCKET_PUBLIC && e.S3_ACCESS_KEY_ID && e.S3_SECRET_ACCESS_KEY),
      shiprocket: e.SHIPPING_PROVIDER === 'SHIPROCKET' && !!(e.SHIPROCKET_EMAIL && e.SHIPROCKET_PASSWORD),
      ai: e.AI_PROVIDER === 'anthropic' && !!e.ANTHROPIC_API_KEY,
      sentry: !!e.SENTRY_DSN,
    };
  }
}
