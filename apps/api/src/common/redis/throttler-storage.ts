import type { ThrottlerStorage } from '@nestjs/throttler';
import type { RedisService } from './redis.service.js';

interface ThrottlerStorageRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

/**
 * Redis-backed storage for @nestjs/throttler so rate limits are shared across API instances.
 * Fixed-window counter + optional block window, executed atomically in Lua.
 */
const SCRIPT = `
local hitKey = KEYS[1]
local blockKey = KEYS[2]
local ttl = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local blockDuration = tonumber(ARGV[3])
local blockTtl = redis.call('PTTL', blockKey)
if blockTtl > 0 then
  local hits = tonumber(redis.call('GET', hitKey) or '0')
  return { hits, redis.call('PTTL', hitKey), 1, blockTtl }
end
local hits = redis.call('INCR', hitKey)
if hits == 1 then redis.call('PEXPIRE', hitKey, ttl) end
local pttl = redis.call('PTTL', hitKey)
if hits > limit then
  redis.call('SET', blockKey, '1', 'PX', blockDuration)
  return { hits, pttl, 1, blockDuration }
end
return { hits, pttl, 0, 0 }
`;

export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(private readonly redis: RedisService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const base = `throttle:${throttlerName}:${key}`;
    const res = (await this.redis.client.eval(
      SCRIPT,
      2,
      `${base}:hits`,
      `${base}:block`,
      String(ttl),
      String(limit),
      String(blockDuration > 0 ? blockDuration : ttl),
    )) as [number, number, number, number];
    return {
      totalHits: Number(res[0]),
      timeToExpire: Math.ceil(Math.max(0, Number(res[1])) / 1000),
      isBlocked: Number(res[2]) === 1,
      timeToBlockExpire: Math.ceil(Math.max(0, Number(res[3])) / 1000),
    };
  }
}
