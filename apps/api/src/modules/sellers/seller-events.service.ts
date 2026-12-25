import { Injectable } from '@nestjs/common';
import { UserContextService } from '../../common/auth/user-context.service.js';
import { DomainEvents } from '../../common/events/domain-events.js';
import { renderEmail } from '../../common/messaging/email-template.js';
import { AppConfig } from '../../config/app-config.js';
import { NotificationsService } from '../notifications/notifications.service.js';

export interface SellerMessage {
  title: string;
  body: string;
  /** extra email paragraphs after `body` */
  paragraphs?: string[];
  /** seller panel path, e.g. "/seller/onboarding" */
  path: string;
  cta?: string;
  /** send an email as well as the in-app/push notification (default true) */
  email?: boolean;
  data?: Record<string, string | number | boolean | null>;
}

/**
 * Side-effects shared by seller onboarding, admin decisions and payouts:
 * auth-context invalidation, the `seller.status_changed` domain event and seller notifications.
 */
@Injectable()
export class SellerEventsService {
  constructor(
    private readonly users: UserContextService,
    private readonly events: DomainEvents,
    private readonly notifications: NotificationsService,
    private readonly config: AppConfig,
  ) {}

  /** Call AFTER the transaction that changed the status has committed. */
  async statusChanged(seller: { id: string; userId: string }, status: string): Promise<void> {
    await this.users.invalidate(seller.userId);
    await this.events.emit('seller.status_changed', { sellerId: seller.id, userId: seller.userId, status });
  }

  /** In-app + push notification to the seller's user, plus a branded email unless `email: false`. */
  async notify(userId: string, msg: SellerMessage): Promise<void> {
    const url = `${this.config.env.WEB_URL.replace(/\/$/, '')}${msg.path}`;
    await this.notifications.notify(userId, {
      type: 'SELLER',
      title: msg.title,
      body: msg.body,
      data: { url: msg.path, ...(msg.data ?? {}) },
      email:
        msg.email === false
          ? null
          : renderEmail({
              subject: `${msg.title} — RSHUB Seller`,
              preheader: msg.body,
              heading: msg.title,
              paragraphs: [msg.body, ...(msg.paragraphs ?? [])],
              cta: { label: msg.cta ?? 'Open seller panel', url },
            }),
    });
  }
}
