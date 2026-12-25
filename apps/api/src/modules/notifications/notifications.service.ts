import { Injectable, Logger } from '@nestjs/common';
import type { NotificationView, Permission } from '@rshub/shared';
import type { EmailContent } from '../../common/messaging/email-template.js';
import { MailService } from '../../common/messaging/mail.service.js';
import { PushService } from '../../common/messaging/push.service.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import type { NotificationType } from '../../generated/prisma/client.js';

export interface NotifyInput {
  type: NotificationType;
  title: string;
  body: string;
  /** deep-link data, e.g. { orderId, url: '/account/orders/…' } — values are stringified for push */
  data?: Record<string, string | number | boolean | null>;
  /** send a push notification to the user's devices (default true) */
  push?: boolean;
  /** also send this email (to the user's verified or unverified email address) */
  email?: EmailContent | null;
}

/**
 * Multi-channel user notifications: in-app (always), push (FCM) and email (optional).
 * Delivery failures on push/email are logged and never fail the calling business operation.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
    private readonly mail: MailService,
  ) {}

  async notify(userId: string, input: NotifyInput): Promise<void> {
    try {
      await this.prisma.notification.create({
        data: { userId, type: input.type, title: input.title, body: input.body, data: (input.data ?? undefined) as never },
      });
      if (input.push !== false) await this.pushToUser(userId, input);
      if (input.email) {
        const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
        if (user?.email) this.mail.sendSafe(user.email, input.email);
      }
    } catch (err) {
      this.logger.error(`notify(${userId}) failed: ${(err as Error).message}`);
    }
  }

  async notifySeller(sellerId: string, input: NotifyInput): Promise<void> {
    const seller = await this.prisma.seller.findUnique({ where: { id: sellerId }, select: { userId: true } });
    if (seller) await this.notify(seller.userId, input);
  }

  /** Notify every admin user holding `permission` (in-app only by default). */
  async notifyAdmins(permission: Permission, input: NotifyInput): Promise<void> {
    const users = await this.prisma.user.findMany({
      where: { status: 'ACTIVE', roles: { some: { role: { permissions: { some: { permission: { key: permission } } } } } } },
      select: { id: true },
      take: 200,
    });
    await Promise.all(users.map((u) => this.notify(u.id, { push: false, ...input })));
  }

  /** Push only (no in-app row) — used by broadcasts that bulk-insert in-app notifications separately. */
  async pushOnly(userId: string, input: NotifyInput): Promise<void> {
    try {
      await this.pushToUser(userId, input);
    } catch (err) {
      this.logger.error(`push(${userId}) failed: ${(err as Error).message}`);
    }
  }

  private async pushToUser(userId: string, input: NotifyInput): Promise<void> {
    const tokens = await this.prisma.deviceToken.findMany({ where: { userId }, select: { token: true } });
    if (tokens.length === 0) return;
    const data = Object.fromEntries(Object.entries(input.data ?? {}).map(([k, v]) => [k, String(v ?? '')]));
    const { invalidTokens } = await this.push.send(tokens.map((t) => t.token), { title: input.title, body: input.body, data });
    if (invalidTokens.length) await this.prisma.deviceToken.deleteMany({ where: { token: { in: invalidTokens } } });
  }

  toView(n: { id: string; type: string; title: string; body: string; data: unknown; readAt: Date | null; createdAt: Date }): NotificationView {
    return {
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      data: (n.data as Record<string, unknown> | null) ?? null,
      readAt: n.readAt?.toISOString() ?? null,
      createdAt: n.createdAt.toISOString(),
    };
  }
}
