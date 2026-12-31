import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { AppConfig } from '../../config/app-config.js';
import { MemoryRedisClient } from './memory-redis.js';

/**
 * Thin wrapper over ioredis. All keys are namespaced with REDIS_KEY_PREFIX.
 * Used for session cache, rate limiting, OTP throttles and catalog response caching.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  readonly client: Redis;
  /**
   * True when every API instance sees the same store (real Redis). False for REDIS_URL=memory://, where
   * security-relevant caches (sessions, permissions) must be bypassed: a logout or role change on one
   * instance would not reach the copies cached by others.
   */
  readonly shared: boolean = true;

  constructor(config: AppConfig) {
    if (config.env.REDIS_URL.startsWith('memory:')) {
      // Single-instance hosts without Redis (see memory-redis.ts). Same API surface, kept in process.
      this.client = new MemoryRedisClient(config.env.REDIS_KEY_PREFIX) as unknown as Redis;
      this.shared = false;
      this.logger.warn('REDIS_URL=memory:// — using in-process storage (single API instance only)');
      return;
    }
    this.client = new Redis(config.env.REDIS_URL, {
      keyPrefix: config.env.REDIS_KEY_PREFIX,
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
    });
    this.client.on('error', (err: Error) => this.logger.error(`Redis error: ${err.message}`));
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit().catch(() => this.client.disconnect());
  }

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.client.get(key);
    if (raw == null) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    await this.client.set(key, JSON.stringify(value), 'EX', Math.max(1, Math.floor(ttlSeconds)));
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length) await this.client.del(...keys);
  }

  /** Cache-aside helper: returns cached JSON or computes, stores and returns it. */
  async remember<T>(key: string, ttlSeconds: number, compute: () => Promise<T>): Promise<T> {
    const hit = await this.getJson<T>(key);
    if (hit !== null) return hit;
    const value = await compute();
    if (value !== undefined) await this.setJson(key, value, ttlSeconds);
    return value;
  }

  /** Increment a counter with a TTL set on first hit. Returns the new count. */
  async incrWithTtl(key: string, ttlSeconds: number): Promise<number> {
    const results = await this.client.multi().incr(key).expire(key, ttlSeconds, 'NX').exec();
    return Number(results?.[0]?.[1] ?? 0);
  }

  /** Delete keys matching a pattern (pattern WITHOUT the global prefix). Uses SCAN; safe for prod. */
  async deleteByPattern(pattern: string): Promise<number> {
    const prefix = this.client.options.keyPrefix ?? '';
    let cursor = '0';
    let deleted = 0;
    do {
      const [next, keys] = await this.client.scan(cursor, 'MATCH', `${prefix}${pattern}`, 'COUNT', 200);
      cursor = next;
      if (keys.length) {
        // keys come back fully prefixed; strip prefix because del() re-applies it
        deleted += await this.client.del(...keys.map((k) => k.slice(prefix.length)));
      }
    } while (cursor !== '0');
    return deleted;
  }
}
