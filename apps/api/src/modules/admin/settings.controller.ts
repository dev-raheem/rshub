import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DEFAULT_SETTINGS, type SettingKey } from '@rshub/shared';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, Public, RequirePermissions } from '../../common/auth/decorators.js';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { SettingsService } from '../../common/settings/settings.service.js';
import { AppConfig, type IntegrationStatus } from '../../config/app-config.js';
import type { Env } from '../../config/env.js';
import { isSettingKey, parseSettingValue, SETTING_KEYS } from './settings-schemas.js';

export interface AdminSettingView {
  key: SettingKey;
  value: unknown;
  defaultValue: unknown;
  isDefault: boolean;
  updatedAt: string | null;
  updatedById: string | null;
}

export interface IntegrationView {
  configured: boolean;
  /** env variables (names only, never values) that must be set for the integration to work */
  missingEnv: string[];
}

export interface PublicSettings {
  freeShippingThresholdPaise: number;
  shippingFeePaise: number;
  codEnabled: boolean;
  codFeePaise: number;
  codMaxOrderPaise: number;
  returnWindowDays: number;
  grievanceOfficer: { name: string; email: string; phone: string; address: string };
  legalEntity: { name: string; gstin: string; cin: string; address: string };
  razorpayEnabled: boolean;
}

type Requirement = keyof Env | { env: keyof Env; equals: string };

/** Mirrors AppConfig.integrations: what each integration needs from the environment. */
const INTEGRATION_ENV: Record<keyof IntegrationStatus, Requirement[]> = {
  razorpay: ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'],
  razorpayWebhook: ['RAZORPAY_WEBHOOK_SECRET'],
  smtp: ['SMTP_HOST'],
  msg91: ['MSG91_AUTH_KEY', 'MSG91_OTP_TEMPLATE_ID'],
  fcm: ['FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY'],
  s3: [{ env: 'STORAGE_DRIVER', equals: 's3' }, 'S3_BUCKET_PUBLIC', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'],
  shiprocket: [{ env: 'SHIPPING_PROVIDER', equals: 'SHIPROCKET' }, 'SHIPROCKET_EMAIL', 'SHIPROCKET_PASSWORD'],
  ai: [{ env: 'AI_PROVIDER', equals: 'anthropic' }, 'ANTHROPIC_API_KEY'],
  sentry: ['SENTRY_DSN'],
};

const putSchema = z.object({ value: z.unknown() });

@ApiTags('admin: settings')
@Controller()
export class SettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
  ) {}

  @Get('admin/settings')
  @RequirePermissions('settings.manage')
  async list(): Promise<AdminSettingView[]> {
    const [values, rows] = await Promise.all([this.settings.all(), this.prisma.setting.findMany()]);
    const meta = new Map(rows.map((r) => [r.key, r]));
    return SETTING_KEYS.map((key) => this.view(key, values[key], meta.get(key)));
  }

  @Put('admin/settings/:key')
  @RequirePermissions('settings.manage')
  async update(
    @CurrentUser() actor: AuthUser,
    @Param('key', { schema: z.string().trim().min(1).max(80) }) key: string,
    @Body({ schema: putSchema }) body: z.infer<typeof putSchema>,
  ): Promise<AdminSettingView> {
    if (!isSettingKey(key)) throw AppException.notFound('Setting');
    const parsed = parseSettingValue(key, body.value);
    if (!parsed.ok) {
      const first = parsed.issues[0];
      throw AppException.badRequest(first ? `${first.path}: ${first.message}` : 'Invalid value', ErrorCode.VALIDATION_FAILED, parsed.issues);
    }
    if (key === 'shipping.provider' && parsed.value === 'SHIPROCKET' && !(this.config.env.SHIPROCKET_EMAIL && this.config.env.SHIPROCKET_PASSWORD)) {
      throw AppException.notConfigured('Shiprocket');
    }
    await this.settings.set(key, parsed.value as never, actor.id);
    const [values, row] = await Promise.all([this.settings.all(), this.prisma.setting.findUnique({ where: { key } })]);
    return this.view(key, values[key], row ?? undefined);
  }

  @Get('admin/integrations')
  @RequirePermissions('settings.manage')
  integrations(): Record<keyof IntegrationStatus, IntegrationView> {
    const status = this.config.integrations;
    const env = this.config.env;
    const out = {} as Record<keyof IntegrationStatus, IntegrationView>;
    for (const [name, reqs] of Object.entries(INTEGRATION_ENV) as [keyof IntegrationStatus, Requirement[]][]) {
      const missingEnv = reqs.flatMap((r) => {
        if (typeof r === 'string') return String(env[r] ?? '').trim() ? [] : [r];
        return String(env[r.env]) === r.equals ? [] : [`${r.env}=${r.equals}`];
      });
      out[name] = { configured: status[name], missingEnv };
    }
    return out;
  }

  /** Storefront / app configuration that clients need before checkout (no auth). */
  @Public()
  @Get('settings/public')
  async publicSettings(): Promise<PublicSettings> {
    const s = await this.settings.all();
    const grievance = s['platform.grievanceOfficer'] as PublicSettings['grievanceOfficer'];
    const legal = s['platform.legalEntity'] as PublicSettings['legalEntity'];
    return {
      freeShippingThresholdPaise: Number(s['shipping.freeThresholdPaise']),
      shippingFeePaise: Number(s['shipping.feePaise']),
      codEnabled: Boolean(s['payment.codEnabled']),
      codFeePaise: Number(s['payment.codFeePaise']),
      codMaxOrderPaise: Number(s['payment.codMaxOrderPaise']),
      returnWindowDays: Number(s['returns.defaultWindowDays']),
      grievanceOfficer: { name: grievance.name, email: grievance.email, phone: grievance.phone, address: grievance.address },
      legalEntity: { name: legal.name, gstin: legal.gstin, cin: legal.cin, address: legal.address },
      razorpayEnabled: this.config.integrations.razorpay && Boolean(s['payment.razorpayEnabled']),
    };
  }

  private view(key: SettingKey, value: unknown, row?: { updatedAt: Date; updatedById: string | null }): AdminSettingView {
    const defaultValue = DEFAULT_SETTINGS[key];
    return {
      key,
      value,
      defaultValue,
      isDefault: !row,
      updatedAt: row?.updatedAt.toISOString() ?? null,
      updatedById: row?.updatedById ?? null,
    };
  }
}
