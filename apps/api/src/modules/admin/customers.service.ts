import { Injectable } from '@nestjs/common';
import type { Address, OrderStatus, OrderSummary, Paginated, PaymentMethod, PaymentStatus } from '@rshub/shared';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { SessionService } from '../../common/auth/session.service.js';
import { UserContextService } from '../../common/auth/user-context.service.js';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppException } from '../../common/errors/app-exception.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { renderEmail } from '../../common/messaging/email-template.js';
import { MailService } from '../../common/messaging/mail.service.js';
import { Prisma, PrismaService } from '../../common/prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AdminErrorCode } from './admin-errors.js';
import { countOtherActiveSuperAdmins, loadActor, lockRbac } from './rbac-tx.js';
import { revenueOrderWhere } from './revenue.js';
import { assertSuspendAllowed, SUPER_ADMIN } from './staff-rules.js';

export interface CustomerStats {
  orderCount: number;
  totalSpentPaise: number;
  lastOrderAt: string | null;
}

export interface AdminCustomerListItem extends CustomerStats {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  avatarUrl: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
  emailVerified: boolean;
  phoneVerified: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AdminCustomerDetail extends AdminCustomerListItem {
  roles: string[];
  marketingOptIn: boolean;
  personalizationEnabled: boolean;
  deletedAt: string | null;
  seller: { id: string; storeName: string; slug: string; status: string } | null;
  addresses: Address[];
  recentOrders: OrderSummary[];
  counts: { tickets: number; openTickets: number; reviews: number };
}

export interface DataRequestView {
  id: string;
  type: 'EXPORT' | 'DELETE';
  status: 'PENDING' | 'COMPLETED' | 'REJECTED';
  note: string | null;
  createdAt: string;
  completedAt: string | null;
  user: { id: string; name: string; email: string | null; phone: string | null; status: string };
}

/** Order statuses during which an account cannot be erased (fulfilment or after-sales in flight). */
const OPEN_ORDER_STATUSES: OrderStatus[] = [
  'CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY',
  'RETURN_REQUESTED', 'RETURN_APPROVED', 'RETURNED', 'REFUND_INITIATED',
];

const customerListSelect = {
  id: true, name: true, email: true, phone: true, avatarUrl: true, status: true,
  emailVerifiedAt: true, phoneVerifiedAt: true, createdAt: true, lastLoginAt: true,
} satisfies Prisma.UserSelect;

type CustomerRow = Prisma.UserGetPayload<{ select: typeof customerListSelect }>;

const dataRequestInclude = { user: { select: { id: true, name: true, email: true, phone: true, status: true } } } satisfies Prisma.DataRequestInclude;

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly userContext: UserContextService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(q: {
    page: number; pageSize: number; q?: string; status?: 'ACTIVE' | 'SUSPENDED' | 'DELETED'; sort: 'newest' | 'oldest' | 'name';
  }): Promise<Paginated<AdminCustomerListItem>> {
    const where: Prisma.UserWhereInput = {
      roles: { some: { role: { key: 'CUSTOMER' } } },
      status: q.status ?? { not: 'DELETED' },
      ...(q.q ? { OR: searchConditions(q.q) } : {}),
    };
    const orderBy: Prisma.UserOrderByWithRelationInput[] =
      q.sort === 'name' ? [{ name: 'asc' }, { id: 'asc' }] : [{ createdAt: q.sort === 'oldest' ? 'asc' : 'desc' }, { id: 'asc' }];
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({ where, select: customerListSelect, orderBy, ...skipTake(q) }),
      this.prisma.user.count({ where }),
    ]);
    const stats = await this.stats(rows.map((r) => r.id));
    return paginated(rows.map((r) => toListItem(r, stats.get(r.id))), total, q);
  }

  async detail(id: string): Promise<AdminCustomerDetail> {
    const u = await this.prisma.user.findUnique({
      where: { id },
      select: {
        ...customerListSelect,
        marketingOptIn: true,
        personalizationEnabled: true,
        deletedAt: true,
        roles: { select: { role: { select: { key: true } } } },
        seller: { select: { id: true, storeName: true, slug: true, status: true } },
        addresses: { where: { deletedAt: null }, orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }] },
      },
    });
    if (!u) throw AppException.notFound('Customer');
    const [stats, orders, tickets, openTickets, reviews] = await Promise.all([
      this.stats([id]),
      this.prisma.order.findMany({
        where: { userId: id },
        orderBy: { placedAt: 'desc' },
        take: 10,
        include: { items: { select: { title: true, imageUrl: true, quantity: true }, orderBy: { createdAt: 'asc' } } },
      }),
      this.prisma.supportTicket.count({ where: { userId: id } }),
      this.prisma.supportTicket.count({ where: { userId: id, status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
      this.prisma.review.count({ where: { userId: id } }),
    ]);
    return {
      ...toListItem(u, stats.get(id)),
      roles: u.roles.map((r) => r.role.key),
      marketingOptIn: u.marketingOptIn,
      personalizationEnabled: u.personalizationEnabled,
      deletedAt: u.deletedAt?.toISOString() ?? null,
      seller: u.seller,
      addresses: u.addresses.map((a) => ({
        id: a.id, name: a.name, phone: a.phone, line1: a.line1, line2: a.line2, landmark: a.landmark,
        city: a.city, state: a.state, pincode: a.pincode, type: a.type, isDefault: a.isDefault,
      })),
      recentOrders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status as OrderStatus,
        paymentMethod: o.paymentMethod as PaymentMethod,
        paymentStatus: o.paymentStatus as PaymentStatus,
        totalPaise: o.totalPaise,
        itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
        lineCount: o.items.length,
        previewItems: o.items.slice(0, 3).map((i) => ({ title: i.title, imageUrl: i.imageUrl })),
        placedAt: o.placedAt.toISOString(),
        deliveredAt: o.deliveredAt?.toISOString() ?? null,
      })),
      counts: { tickets, openTickets, reviews },
    };
  }

  async suspend(actor: AuthUser, id: string, reason: string): Promise<AdminCustomerListItem> {
    const user = await this.prisma.$transaction(async (tx) => {
      await lockRbac(tx);
      const target = await tx.user.findUnique({ where: { id }, select: { ...customerListSelect, roles: { select: { role: { select: { key: true } } } } } });
      if (!target) throw AppException.notFound('Customer');
      assertSuspendAllowed({
        actor: await loadActor(tx, actor.id),
        targetId: id,
        targetRoles: target.roles.map((r) => r.role.key),
        otherActiveSuperAdmins: await countOtherActiveSuperAdmins(tx, id),
      });
      if (target.status !== 'ACTIVE') {
        throw AppException.conflict(`This account is already ${target.status.toLowerCase()}.`, AdminErrorCode.INVALID_ACCOUNT_STATE);
      }
      const updated = await tx.user.update({ where: { id }, data: { status: 'SUSPENDED' }, select: customerListSelect });
      await this.audit.record({ action: 'customer.suspend', entityType: 'User', entityId: id, before: { status: target.status }, after: { status: 'SUSPENDED', reason } }, tx);
      return updated;
    });
    await this.sessions.revokeAll(id);
    await this.userContext.invalidate(id);
    if (user.email) {
      this.mail.sendSafe(
        user.email,
        renderEmail({
          subject: 'Your RSHUB account has been suspended',
          heading: 'Account suspended',
          paragraphs: [
            `Hi ${user.name.split(' ')[0]}, your RSHUB account has been suspended and you have been signed out on all devices.`,
            `Reason: ${reason}`,
            'If you believe this is a mistake, please contact RSHUB support.',
          ],
        }),
      );
    }
    return toListItem(user, (await this.stats([id])).get(id));
  }

  async reactivate(actor: AuthUser, id: string): Promise<AdminCustomerListItem> {
    const user = await this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id }, select: { ...customerListSelect, roles: { select: { role: { select: { key: true } } } } } });
      if (!target) throw AppException.notFound('Customer');
      // Mirror of the suspend rule: only a Super Admin may bring a suspended Super Admin back.
      if (target.roles.some((r) => r.role.key === SUPER_ADMIN) && !(await loadActor(tx, actor.id)).roles.includes(SUPER_ADMIN)) {
        throw AppException.forbidden('Only a Super Admin can reactivate another Super Admin.', AdminErrorCode.SUPER_ADMIN_REQUIRED);
      }
      if (target.status !== 'SUSPENDED') {
        throw AppException.conflict('Only suspended accounts can be reactivated.', AdminErrorCode.INVALID_ACCOUNT_STATE);
      }
      const updated = await tx.user.update({
        where: { id },
        data: { status: 'ACTIVE', failedLoginCount: 0, lockedUntil: null },
        select: customerListSelect,
      });
      await this.audit.record({ action: 'customer.reactivate', entityType: 'User', entityId: id, before: { status: 'SUSPENDED' }, after: { status: 'ACTIVE' } }, tx);
      return updated;
    });
    await this.userContext.invalidate(id);
    return toListItem(user, (await this.stats([id])).get(id));
  }

  // ── DPDP data requests ────────────────────────────────────────────────────
  async listDataRequests(q: {
    page: number; pageSize: number; status?: 'PENDING' | 'COMPLETED' | 'REJECTED'; type?: 'EXPORT' | 'DELETE';
  }): Promise<Paginated<DataRequestView>> {
    const where: Prisma.DataRequestWhereInput = { ...(q.status ? { status: q.status } : {}), ...(q.type ? { type: q.type } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.dataRequest.findMany({ where, include: dataRequestInclude, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], ...skipTake(q) }),
      this.prisma.dataRequest.count({ where }),
    ]);
    return paginated(rows.map(toDataRequestView), total, q);
  }

  /**
   * EXPORT: marks the request done (the customer downloads their data from GET /me/data-export).
   * DELETE: anonymises the account but keeps orders, invoices, payments and support history for
   * legal retention (GST / Income-tax record keeping).
   */
  async completeDataRequest(actor: AuthUser, id: string): Promise<DataRequestView> {
    const request = await this.prisma.dataRequest.findUnique({ where: { id }, include: dataRequestInclude });
    if (!request) throw AppException.notFound('Data request');
    if (request.status !== 'PENDING') throw AppException.conflict('This request has already been processed.', AdminErrorCode.REQUEST_ALREADY_PROCESSED);

    if (request.type === 'EXPORT') {
      const done = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.dataRequest.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'COMPLETED', completedAt: new Date() } });
        if (claimed.count === 0) throw AppException.conflict('This request has already been processed.', AdminErrorCode.REQUEST_ALREADY_PROCESSED);
        await this.audit.record({ action: 'data_request.complete', entityType: 'DataRequest', entityId: id, after: { type: 'EXPORT', userId: request.userId } }, tx);
        return tx.dataRequest.findUniqueOrThrow({ where: { id }, include: dataRequestInclude });
      });
      await this.notifications.notify(request.userId, {
        type: 'SYSTEM',
        title: 'Your data export is ready',
        body: 'Download a copy of your personal data from Account → Privacy.',
        data: { url: '/account/privacy' },
      });
      return toDataRequestView(done);
    }

    if (request.userId === actor.id) {
      throw AppException.forbidden('You cannot erase your own account from the admin panel.', AdminErrorCode.CANNOT_MODIFY_SELF);
    }
    const target = await this.prisma.user.findUniqueOrThrow({
      where: { id: request.userId },
      select: {
        id: true,
        email: true,
        status: true,
        roles: { select: { role: { select: { key: true, _count: { select: { permissions: true } } } } } },
        seller: { select: { status: true } },
      },
    });
    if (target.roles.some((r) => r.role._count.permissions > 0)) {
      throw AppException.conflict('This is a staff account. Remove its staff roles before erasing it.', AdminErrorCode.STAFF_ACCOUNT);
    }
    if (target.seller && ['APPROVED', 'PENDING_REVIEW'].includes(target.seller.status)) {
      throw AppException.conflict('This user runs a seller account. Suspend or close the seller account first.', AdminErrorCode.SELLER_ACCOUNT_ACTIVE);
    }
    const openOrders = await this.prisma.order.count({ where: { userId: target.id, status: { in: OPEN_ORDER_STATUSES } } });
    if (openOrders > 0) {
      throw AppException.conflict(
        `This customer has ${openOrders} order(s) still being delivered, returned or refunded. Complete them first.`,
        AdminErrorCode.ACTIVE_ORDERS,
        { openOrders },
      );
    }

    // Sign the user out everywhere first (clears the session cache), then erase in one transaction.
    await this.sessions.revokeAll(target.id);
    const done = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.dataRequest.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'COMPLETED', completedAt: new Date() } });
      if (claimed.count === 0) throw AppException.conflict('This request has already been processed.', AdminErrorCode.REQUEST_ALREADY_PROCESSED);
      const userId = target.id;
      await tx.address.deleteMany({ where: { userId } });
      await tx.session.deleteMany({ where: { userId } });
      await tx.deviceToken.deleteMany({ where: { userId } });
      await tx.productView.deleteMany({ where: { userId } });
      await tx.wishlist.deleteMany({ where: { userId } });
      await tx.cart.deleteMany({ where: { userId } });
      await tx.verificationToken.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.aiConversation.deleteMany({ where: { userId } });
      await tx.userRole.deleteMany({ where: { userId } });
      if (target.email) await tx.newsletterSubscriber.deleteMany({ where: { email: target.email } });
      await tx.user.update({
        where: { id: userId },
        data: {
          name: 'Deleted user',
          email: null,
          phone: null,
          passwordHash: null,
          avatarUrl: null,
          status: 'DELETED',
          deletedAt: new Date(),
          emailVerifiedAt: null,
          phoneVerifiedAt: null,
          marketingOptIn: false,
          personalizationEnabled: false,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      await this.audit.record(
        { action: 'data_request.complete', entityType: 'DataRequest', entityId: id, before: { userStatus: target.status }, after: { type: 'DELETE', userId, anonymised: true } },
        tx,
      );
      return tx.dataRequest.findUniqueOrThrow({ where: { id }, include: dataRequestInclude });
    });
    await this.userContext.invalidate(target.id);
    return toDataRequestView(done);
  }

  async rejectDataRequest(id: string, note: string): Promise<DataRequestView> {
    const done = await this.prisma.$transaction(async (tx) => {
      const request = await tx.dataRequest.findUnique({ where: { id } });
      if (!request) throw AppException.notFound('Data request');
      const claimed = await tx.dataRequest.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'REJECTED', note, completedAt: new Date() } });
      if (claimed.count === 0) throw AppException.conflict('This request has already been processed.', AdminErrorCode.REQUEST_ALREADY_PROCESSED);
      await this.audit.record(
        { action: 'data_request.reject', entityType: 'DataRequest', entityId: id, before: { status: 'PENDING', note: request.note }, after: { status: 'REJECTED', note } },
        tx,
      );
      return tx.dataRequest.findUniqueOrThrow({ where: { id }, include: dataRequestInclude });
    });
    await this.notifications.notify(done.userId, {
      type: 'SYSTEM',
      title: done.type === 'DELETE' ? 'Account deletion request declined' : 'Data export request declined',
      body: note,
      data: { url: '/account/privacy' },
    });
    return toDataRequestView(done);
  }

  /** Revenue-order stats (see ./revenue.ts) per user. */
  private async stats(userIds: string[]): Promise<Map<string, CustomerStats>> {
    if (userIds.length === 0) return new Map();
    const groups = await this.prisma.order.groupBy({
      by: ['userId'],
      where: { userId: { in: userIds }, ...revenueOrderWhere },
      _count: { _all: true },
      _sum: { totalPaise: true },
      _max: { placedAt: true },
    });
    return new Map(
      groups.map((g) => [
        g.userId,
        { orderCount: g._count._all, totalSpentPaise: g._sum.totalPaise ?? 0, lastOrderAt: g._max.placedAt?.toISOString() ?? null },
      ]),
    );
  }
}

function searchConditions(term: string): Prisma.UserWhereInput[] {
  const t = term.trim();
  const digits = t.replace(/\D/g, '');
  const or: Prisma.UserWhereInput[] = [
    { name: { contains: t, mode: 'insensitive' } },
    { email: { contains: t, mode: 'insensitive' } },
    { id: t },
  ];
  if (digits.length >= 4) or.push({ phone: { contains: digits.length > 10 ? digits.slice(-10) : digits } });
  return or;
}

function toListItem(u: CustomerRow, s?: CustomerStats): AdminCustomerListItem {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    avatarUrl: u.avatarUrl,
    status: u.status,
    emailVerified: !!u.emailVerifiedAt,
    phoneVerified: !!u.phoneVerifiedAt,
    createdAt: u.createdAt.toISOString(),
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    orderCount: s?.orderCount ?? 0,
    totalSpentPaise: s?.totalSpentPaise ?? 0,
    lastOrderAt: s?.lastOrderAt ?? null,
  };
}

function toDataRequestView(r: Prisma.DataRequestGetPayload<{ include: typeof dataRequestInclude }>): DataRequestView {
  return {
    id: r.id,
    type: r.type,
    status: r.status,
    note: r.note,
    createdAt: r.createdAt.toISOString(),
    completedAt: r.completedAt?.toISOString() ?? null,
    user: r.user,
  };
}
