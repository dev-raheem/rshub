import { Injectable, type OnModuleInit } from '@nestjs/common';
import { DomainEvents } from '../../common/events/domain-events.js';
import { RedisService } from '../../common/redis/redis.service.js';

export const HOME_CACHE_KEY = 'cms:home';
export const HOME_CACHE_TTL = 60;
export const bannersCacheKey = (placement: string) => `cms:banners:${placement}`;

/**
 * Public CMS responses (/home, /banners) are cached in Redis for 60 s. Every CMS mutation calls
 * `invalidate()`; catalog-visibility events (product approved/archived, seller suspended) do too so
 * the homepage never shows a product for longer than necessary after it stops being sellable.
 */
@Injectable()
export class CmsCacheService implements OnModuleInit {
  constructor(
    private readonly redis: RedisService,
    private readonly events: DomainEvents,
  ) {}

  onModuleInit(): void {
    this.events.on('product.changed', async (e) => {
      if (e.change !== 'stock') await this.invalidate();
    });
    this.events.on('seller.status_changed', async () => this.invalidate());
  }

  async invalidate(): Promise<void> {
    await this.redis.deleteByPattern('cms:*');
  }
}
