import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { deviceTokenSchema } from '@rshub/shared';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators.js';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppException } from '../../common/errors/app-exception.js';
import { pageQuerySchema, paginated, skipTake, type PageQuery } from '../../common/http/pagination.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { NotificationsService } from './notifications.service.js';

const broadcastSchema = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(3).max(500),
  audience: z.enum(['ALL', 'CUSTOMERS', 'SELLERS', 'MARKETING_OPT_IN']),
  push: z.boolean().default(true),
  url: z.string().trim().max(300).optional(),
});

@ApiTags('notifications')
@Controller()
export class NotificationsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  @Get('notifications')
  async list(@CurrentUser() user: AuthUser, @Query({ schema: pageQuerySchema }) q: PageQuery) {
    const where = { userId: user.id };
    const [rows, total] = await Promise.all([
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.notification.count({ where }),
    ]);
    return paginated(rows.map((n) => this.notifications.toView(n)), total, q);
  }

  @Get('notifications/unread-count')
  async unreadCount(@CurrentUser() user: AuthUser) {
    return { count: await this.prisma.notification.count({ where: { userId: user.id, readAt: null } }) };
  }

  @Post('notifications/:id/read')
  @HttpCode(204)
  async markRead(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const res = await this.prisma.notification.updateMany({ where: { id, userId: user.id, readAt: null }, data: { readAt: new Date() } });
    if (res.count === 0) {
      const exists = await this.prisma.notification.count({ where: { id, userId: user.id } });
      if (!exists) throw AppException.notFound('Notification');
    }
  }

  @Post('notifications/read-all')
  @HttpCode(204)
  async markAllRead(@CurrentUser() user: AuthUser) {
    await this.prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
  }

  /** Register an FCM device token for push notifications (mobile app / web push). */
  @Post('notifications/devices')
  @HttpCode(204)
  async registerDevice(@CurrentUser() user: AuthUser, @Body({ schema: deviceTokenSchema }) body: z.infer<typeof deviceTokenSchema>) {
    await this.prisma.deviceToken.upsert({
      where: { token: body.token },
      create: { token: body.token, platform: body.platform, userId: user.id },
      update: { userId: user.id, platform: body.platform, lastSeenAt: new Date() },
    });
  }

  @Delete('notifications/devices')
  @HttpCode(204)
  async removeDevice(@CurrentUser() user: AuthUser, @Body({ schema: z.object({ token: z.string().min(10).max(4096) }) }) body: { token: string }) {
    await this.prisma.deviceToken.deleteMany({ where: { token: body.token, userId: user.id } });
  }

  /** Admin broadcast (in-app + optional push). Marketing audience honours opt-in consent. */
  @Post('admin/notifications/broadcast')
  @RequirePermissions('notifications.send')
  async broadcast(@CurrentUser() admin: AuthUser, @Body({ schema: broadcastSchema }) body: z.infer<typeof broadcastSchema>) {
    const where =
      body.audience === 'SELLERS'
        ? { status: 'ACTIVE' as const, seller: { isNot: null } }
        : body.audience === 'CUSTOMERS'
          ? { status: 'ACTIVE' as const, seller: { is: null } }
          : body.audience === 'MARKETING_OPT_IN'
            ? { status: 'ACTIVE' as const, marketingOptIn: true }
            : { status: 'ACTIVE' as const };
    let sent = 0;
    let cursor: string | undefined;
    for (;;) {
      const batch = await this.prisma.user.findMany({
        where, select: { id: true }, take: 500, orderBy: { id: 'asc' },
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      if (batch.length === 0) break;
      await this.prisma.notification.createMany({
        data: batch.map((u) => ({ userId: u.id, type: 'PROMO' as const, title: body.title, body: body.body, data: body.url ? { url: body.url } : undefined })),
      });
      if (body.push) {
        await Promise.all(
          batch.map((u) => this.notifications.pushOnly(u.id, { type: 'PROMO', title: body.title, body: body.body, data: body.url ? { url: body.url } : undefined })),
        );
      }
      sent += batch.length;
      cursor = batch[batch.length - 1]!.id;
    }
    await this.audit.record({ action: 'notification.broadcast', entityType: 'Notification', after: { ...body, sent }, actorId: admin.id });
    return { sent };
  }
}
