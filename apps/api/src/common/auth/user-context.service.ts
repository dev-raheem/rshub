import { Injectable } from '@nestjs/common';
import { ADMIN_ROLES, type Permission, type SellerStatus, type SessionUser } from '@rshub/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';
import type { AuthUser } from './auth-context.js';

const TTL = 60;

/**
 * Builds the AuthUser (roles, permissions, seller) for a user id, cached briefly in Redis.
 * Call `invalidate(userId)` after changing roles, status, seller state or profile fields.
 */
@Injectable()
export class UserContextService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  private key(userId: string): string {
    return `uctx:${userId}`;
  }

  async load(userId: string): Promise<AuthUser | null> {
    // Roles/permissions/status: never cached per instance (see RedisService.shared).
    const cached = this.redis.shared ? await this.redis.getJson<AuthUser>(this.key(userId)) : null;
    if (cached) return cached;
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
        seller: { select: { id: true, storeName: true, slug: true, status: true } },
      },
    });
    if (!u) return null;
    const roles = u.roles.map((r) => r.role.key);
    const permissions = Array.from(
      new Set(u.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.key as Permission))),
    );
    const user: AuthUser = {
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      avatarUrl: u.avatarUrl,
      status: u.status,
      emailVerified: !!u.emailVerifiedAt,
      phoneVerified: !!u.phoneVerifiedAt,
      roles,
      permissions,
      isAdmin: roles.some((r) => (ADMIN_ROLES as string[]).includes(r)) || permissions.length > 0,
      seller: u.seller ? { ...u.seller, status: u.seller.status as SellerStatus } : null,
      personalizationEnabled: u.personalizationEnabled,
      marketingOptIn: u.marketingOptIn,
      createdAt: u.createdAt.toISOString(),
    };
    if (this.redis.shared) await this.redis.setJson(this.key(userId), user, TTL);
    return user;
  }

  async invalidate(userId: string): Promise<void> {
    await this.redis.del(this.key(userId));
  }

  toSessionUser(u: AuthUser): SessionUser {
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      avatarUrl: u.avatarUrl,
      emailVerified: u.emailVerified,
      phoneVerified: u.phoneVerified,
      roles: u.roles,
      permissions: u.permissions,
      isAdmin: u.isAdmin,
      seller: u.seller,
      personalizationEnabled: u.personalizationEnabled,
      marketingOptIn: u.marketingOptIn,
      createdAt: u.createdAt,
    };
  }
}
