import { Injectable } from '@nestjs/common';
import type { Paginated } from '@rshub/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { Prisma, PrismaService } from '../../common/prisma/prisma.service.js';
import { toCsv } from './csv.js';

export interface NewsletterSubscriberView {
  id: string;
  email: string;
  source: string | null;
  subscribed: boolean;
  subscribedAt: string;
  unsubscribedAt: string | null;
}

export type SubscriberStatus = 'subscribed' | 'unsubscribed';

/** Hard cap on a single CSV export (keeps memory bounded; filter by status/q for larger lists). */
export const NEWSLETTER_EXPORT_MAX = 100_000;

@Injectable()
export class NewsletterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Idempotent subscribe keyed on the (lower-cased) email: a new address is inserted, an existing
   * subscriber is left untouched and a previously unsubscribed address is re-subscribed.
   */
  async subscribe(email: string, source: string | null): Promise<{ subscribed: true }> {
    await this.prisma.newsletterSubscriber.upsert({
      where: { email },
      create: { email, source },
      update: { unsubscribedAt: null },
    });
    return { subscribed: true };
  }

  async list(q: { page: number; pageSize: number; q?: string; status?: SubscriberStatus }): Promise<Paginated<NewsletterSubscriberView>> {
    const where = this.where(q);
    const [rows, total] = await Promise.all([
      this.prisma.newsletterSubscriber.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], ...skipTake(q) }),
      this.prisma.newsletterSubscriber.count({ where }),
    ]);
    return paginated(rows.map(toView), total, q);
  }

  /** CSV of subscribers (UTF-8, RFC 4180, formula-injection safe). The export itself is audit-logged. */
  async exportCsv(q: { q?: string; status?: SubscriberStatus }): Promise<{ csv: string; count: number }> {
    const where = this.where(q);
    const rows = await this.prisma.newsletterSubscriber.findMany({ where, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: NEWSLETTER_EXPORT_MAX });
    const csv = toCsv(
      ['email', 'source', 'status', 'subscribedAt', 'unsubscribedAt'],
      rows.map((r) => [r.email, r.source ?? '', r.unsubscribedAt ? 'unsubscribed' : 'subscribed', r.createdAt.toISOString(), r.unsubscribedAt?.toISOString() ?? '']),
    );
    await this.audit.record({ action: 'newsletter.export', entityType: 'NewsletterSubscriber', after: { count: rows.length, filters: q } });
    return { csv, count: rows.length };
  }

  private where(q: { q?: string; status?: SubscriberStatus }): Prisma.NewsletterSubscriberWhereInput {
    return {
      ...(q.status === 'subscribed' ? { unsubscribedAt: null } : q.status === 'unsubscribed' ? { unsubscribedAt: { not: null } } : {}),
      ...(q.q ? { email: { contains: q.q, mode: 'insensitive' } } : {}),
    };
  }
}

function toView(r: { id: string; email: string; source: string | null; createdAt: Date; unsubscribedAt: Date | null }): NewsletterSubscriberView {
  return {
    id: r.id,
    email: r.email,
    source: r.source,
    subscribed: !r.unsubscribedAt,
    subscribedAt: r.createdAt.toISOString(),
    unsubscribedAt: r.unsubscribedAt?.toISOString() ?? null,
  };
}
