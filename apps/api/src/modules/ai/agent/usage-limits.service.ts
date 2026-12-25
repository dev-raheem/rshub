import { Injectable } from '@nestjs/common';
import { AppException } from '../../../common/errors/app-exception.js';
import { RequestContext } from '../../../common/http/request-context.js';
import { RedisService } from '../../../common/redis/redis.service.js';
import { istDateKey } from '../ai-format.js';
import { AiErrorCode, type AiUsageBucket, DAILY_CAPS } from '../ai.constants.js';

/**
 * Per-user (guests: per-IP) daily message caps, counted in Redis per IST calendar day.
 * Complements the per-minute @Throttle limits on the controllers.
 */
@Injectable()
export class UsageLimitsService {
  constructor(private readonly redis: RedisService) {}

  static key(bucket: AiUsageBucket, subject: string, date: string = istDateKey()): string {
    return `ai:daily:${bucket}:${subject}:${date}`;
  }

  /** Counts one message; throws 429 AI_DAILY_LIMIT once the cap is exceeded. */
  async consume(bucket: AiUsageBucket, userId: string | null): Promise<void> {
    const caps = DAILY_CAPS[bucket];
    const subject = userId ? `u:${userId}` : `ip:${RequestContext.get()?.ip ?? 'unknown'}`;
    const cap = userId ? caps.user : caps.guest;
    const used = await this.redis.incrWithTtl(UsageLimitsService.key(bucket, subject), 26 * 3600);
    if (used > cap) {
      throw AppException.tooMany(
        userId
          ? "You've reached today's limit for the AI assistant. Please try again tomorrow."
          : "You've reached today's limit for the AI assistant. Sign in to keep chatting, or try again tomorrow.",
        AiErrorCode.AI_DAILY_LIMIT,
        { limit: cap },
      );
    }
  }
}
