import { Injectable } from '@nestjs/common';
import { LIMITS } from '@rshub/shared';
import { CryptoService } from '../crypto/crypto.service.js';
import { RequestContext } from '../http/request-context.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';

interface CachedSession {
  sessionId: string;
  userId: string;
  expiresAt: string;
  lastSeenAt: string;
}

const SESSION_CACHE_TTL = 300;
const TOUCH_INTERVAL_MS = 5 * 60_000;

/**
 * Server-side sessions. The client holds an opaque 256-bit token; the database stores only its
 * SHA-256. Lookups are cached in Redis; revocation deletes both the row and the cache entry.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly crypto: CryptoService,
  ) {}

  private cacheKey(tokenHash: string): string {
    return `sess:${tokenHash}`;
  }

  async create(userId: string): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
    const token = this.crypto.randomToken(32);
    const tokenHash = this.crypto.sha256(token);
    const ctx = RequestContext.get();
    const expiresAt = new Date(Date.now() + LIMITS.sessionTtlDays * 86_400_000);
    const session = await this.prisma.session.create({
      data: { tokenHash, userId, expiresAt, ip: ctx?.ip ?? null, userAgent: ctx?.userAgent ?? null },
    });
    return { token, sessionId: session.id, expiresAt };
  }

  /** Resolve a raw token to { sessionId, userId } or null if unknown, expired or revoked. */
  async resolve(token: string): Promise<{ sessionId: string; userId: string } | null> {
    if (!token || token.length < 20 || token.length > 200) return null;
    const tokenHash = this.crypto.sha256(token);
    const key = this.cacheKey(tokenHash);
    const useCache = this.redis.shared; // never cache sessions per instance (revocation must be instant)
    let cached = useCache ? await this.redis.getJson<CachedSession>(key) : null;
    if (!cached) {
      const s = await this.prisma.session.findUnique({ where: { tokenHash } });
      if (!s || s.revokedAt || s.expiresAt <= new Date()) return null;
      cached = { sessionId: s.id, userId: s.userId, expiresAt: s.expiresAt.toISOString(), lastSeenAt: s.lastSeenAt.toISOString() };
      if (useCache) await this.redis.setJson(key, cached, SESSION_CACHE_TTL);
    }
    if (new Date(cached.expiresAt) <= new Date()) {
      await this.redis.del(key);
      return null;
    }
    if (Date.now() - new Date(cached.lastSeenAt).getTime() > TOUCH_INTERVAL_MS) {
      const now = new Date();
      cached.lastSeenAt = now.toISOString();
      if (useCache) await this.redis.setJson(key, cached, SESSION_CACHE_TTL);
      await this.prisma.session.updateMany({ where: { id: cached.sessionId }, data: { lastSeenAt: now } });
    }
    return { sessionId: cached.sessionId, userId: cached.userId };
  }

  async revoke(sessionId: string): Promise<void> {
    const s = await this.prisma.session.findUnique({ where: { id: sessionId } });
    if (!s) return;
    await this.prisma.session.update({ where: { id: sessionId }, data: { revokedAt: new Date() } });
    await this.redis.del(this.cacheKey(s.tokenHash));
  }

  /** Revoke every session of a user (password reset, suspension), optionally keeping one. */
  async revokeAll(userId: string, exceptSessionId?: string): Promise<number> {
    const sessions = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
      select: { id: true, tokenHash: true },
    });
    if (sessions.length === 0) return 0;
    await this.prisma.session.updateMany({ where: { id: { in: sessions.map((s) => s.id) } }, data: { revokedAt: new Date() } });
    await this.redis.del(...sessions.map((s) => this.cacheKey(s.tokenHash)));
    return sessions.length;
  }

  async list(userId: string) {
    return this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: 'desc' },
      select: { id: true, ip: true, userAgent: true, createdAt: true, lastSeenAt: true },
    });
  }
}
