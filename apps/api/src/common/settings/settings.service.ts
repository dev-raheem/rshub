import { Injectable } from '@nestjs/common';
import { DEFAULT_SETTINGS, type PricingSettings, type SettingKey } from '@rshub/shared';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';

type SettingValue<K extends SettingKey> = (typeof DEFAULT_SETTINGS)[K] extends boolean
  ? boolean
  : (typeof DEFAULT_SETTINGS)[K] extends number
    ? number
    : (typeof DEFAULT_SETTINGS)[K] extends string
      ? string
      : (typeof DEFAULT_SETTINGS)[K];

const CACHE_KEY = 'settings:all';

/**
 * Runtime-configurable platform settings (shipping fees, COD rules, tax rates, grievance officer…).
 * Stored in the Setting table, cached in Redis for 60s, with DEFAULT_SETTINGS as fallback.
 */
@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
  ) {}

  async all(): Promise<Record<SettingKey, unknown>> {
    const stored = await this.redis.remember<Record<string, unknown>>(CACHE_KEY, 60, async () => {
      const rows = await this.prisma.setting.findMany();
      return Object.fromEntries(rows.map((r) => [r.key, r.value]));
    });
    return { ...DEFAULT_SETTINGS, ...stored } as Record<SettingKey, unknown>;
  }

  async get<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
    const all = await this.all();
    return all[key] as SettingValue<K>;
  }

  async set<K extends SettingKey>(key: K, value: SettingValue<K>, actorId?: string): Promise<void> {
    const before = await this.get(key);
    await this.prisma.setting.upsert({
      where: { key },
      create: { key, value: value as never, updatedById: actorId ?? null },
      update: { value: value as never, updatedById: actorId ?? null },
    });
    await this.redis.del(CACHE_KEY);
    await this.audit.record({ action: 'settings.update', entityType: 'Setting', entityId: key, before, after: value, actorId });
  }

  async pricingSettings(): Promise<PricingSettings> {
    const s = await this.all();
    return {
      freeShippingThresholdPaise: Number(s['shipping.freeThresholdPaise']),
      shippingFeePaise: Number(s['shipping.feePaise']),
      codFeePaise: Number(s['payment.codFeePaise']),
      codEnabled: Boolean(s['payment.codEnabled']),
      codMaxOrderPaise: Number(s['payment.codMaxOrderPaise']),
    };
  }
}
