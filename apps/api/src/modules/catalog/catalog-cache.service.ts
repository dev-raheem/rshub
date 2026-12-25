import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { DomainEvents } from '../../common/events/domain-events.js';
import { RedisService } from '../../common/redis/redis.service.js';

/** All catalog response caches live under this prefix so they can be dropped in one sweep. */
const PREFIX = 'catalog:';

/**
 * Catalog response caching (category tree, category/brand pages, autocomplete).
 * Invalidated wholesale on any catalog mutation, on 'product.changed' (except pure stock changes,
 * which do not affect any cached payload) and on 'seller.status_changed' (store visibility changes counts).
 */
@Injectable()
export class CatalogCacheService implements OnModuleInit {
  private readonly logger = new Logger(CatalogCacheService.name);

  constructor(
    private readonly redis: RedisService,
    private readonly events: DomainEvents,
  ) {}

  onModuleInit(): void {
    this.events.on('product.changed', async (e) => {
      if (e.change !== 'stock') await this.invalidateAll();
    });
    this.events.on('seller.status_changed', async () => {
      await this.invalidateAll();
    });
  }

  /**
   * Cache-aside under the catalog prefix. Falls back to computing when Redis is unavailable.
   * Errors thrown by `compute` (e.g. a 404) propagate and are never cached.
   */
  async remember<T>(key: string, ttlSeconds: number, compute: () => Promise<T>): Promise<T> {
    const fullKey = `${PREFIX}${key}`;
    try {
      const hit = await this.redis.getJson<T>(fullKey);
      if (hit !== null) return hit;
    } catch (err) {
      this.logger.warn(`cache read failed for ${key}: ${(err as Error).message}`);
    }
    const value = await compute();
    if (value !== undefined) {
      try {
        await this.redis.setJson(fullKey, value, ttlSeconds);
      } catch (err) {
        this.logger.warn(`cache write failed for ${key}: ${(err as Error).message}`);
      }
    }
    return value;
  }

  async invalidateAll(): Promise<void> {
    try {
      await this.redis.deleteByPattern(`${PREFIX}*`);
    } catch (err) {
      this.logger.error(`catalog cache invalidation failed: ${(err as Error).message}`);
    }
  }
}
