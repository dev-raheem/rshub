import { Injectable } from '@nestjs/common';
import type { Paginated } from '@rshub/shared';
import { supportTicketSchema } from '@rshub/shared';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppException } from '../../common/errors/app-exception.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { renderEmail } from '../../common/messaging/email-template.js';
import { Prisma, PrismaService } from '../../common/prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  adminTicketDetailInclude,
  adminTicketInclude,
  type AdminSupportTicketDetail,
  type AdminSupportTicketSummary,
  type SupportTicketDetail,
  type SupportTicketSummary,
  ticketDetailInclude,
  ticketSummaryInclude,
  toAdminTicketDetail,
  toAdminTicketSummary,
  toTicketDetail,
  toTicketSummary,
} from './support-dto.js';
import {
  type AdminTicketsQuery,
  type AdminTicketUpdateInput,
  type MyTicketsQuery,
  statusAfterCustomerReply,
  statusAfterStaffReply,
  SupportErrorCode,
  TICKET_PRIORITY,
} from './support.schemas.js';

type TicketInput = z.infer<typeof supportTicketSchema>;

const SNIPPET = 140;
const snippet = (s: string) => (s.length > SNIPPET ? `${s.slice(0, SNIPPET - 1)}…` : s);

/**
 * Customer support tickets. Customers see only their own tickets (404 otherwise); staff with
 * support.manage see all, reply (isStaff) and triage (status, priority, assignee).
 */
@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ── customer ──────────────────────────────────────────────────────────────
  async create(user: AuthUser, input: TicketInput): Promise<SupportTicketDetail> {
    if (input.orderId) {
      const order = await this.prisma.order.findFirst({ where: { id: input.orderId, userId: user.id }, select: { id: true } });
      if (!order) throw AppException.notFound('Order');
    }
    const ticket = await this.prisma.supportTicket.create({
      data: {
        userId: user.id,
        orderId: input.orderId ?? null,
        subject: input.subject,
        priority: TICKET_PRIORITY.NORMAL,
        messages: { create: { authorId: user.id, isStaff: false, body: input.message } },
      },
      include: ticketDetailInclude,
    });
    await this.notifications.notifyAdmins('support.manage', {
      type: 'SUPPORT',
      title: 'New support ticket',
      body: `${user.name}: ${snippet(ticket.subject)}`,
      data: { ticketId: ticket.id, url: `/admin/support/${ticket.id}` },
    });
    return toTicketDetail(ticket);
  }

  async list(user: AuthUser, q: MyTicketsQuery): Promise<Paginated<SupportTicketSummary>> {
    const where: Prisma.SupportTicketWhereInput = { userId: user.id, ...(q.status ? { status: q.status } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.supportTicket.findMany({ where, include: ticketSummaryInclude, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], ...skipTake(q) }),
      this.prisma.supportTicket.count({ where }),
    ]);
    return paginated(rows.map(toTicketSummary), total, q);
  }

  async detail(user: AuthUser, id: string): Promise<SupportTicketDetail> {
    const ticket = await this.prisma.supportTicket.findFirst({ where: { id, userId: user.id }, include: ticketDetailInclude });
    if (!ticket) throw AppException.notFound('Ticket');
    return toTicketDetail(ticket);
  }

  /** Customer reply. A RESOLVED ticket is reopened; a CLOSED ticket rejects replies (open a new one). */
  async reply(user: AuthUser, id: string, body: string): Promise<SupportTicketDetail> {
    const { ticket, reopened } = await this.prisma.$transaction(async (tx) => {
      const current = await tx.supportTicket.findFirst({ where: { id, userId: user.id }, select: { id: true, status: true } });
      if (!current) throw AppException.notFound('Ticket');
      const next = statusAfterCustomerReply(current.status);
      if (next === 'REJECT') {
        throw AppException.conflict('This ticket is closed. Please open a new ticket if you still need help.', SupportErrorCode.TICKET_CLOSED);
      }
      await tx.supportMessage.create({ data: { ticketId: id, authorId: user.id, isStaff: false, body } });
      const ticket = await tx.supportTicket.update({ where: { id }, data: { status: next, updatedAt: new Date() }, include: ticketDetailInclude });
      return { ticket, reopened: current.status !== next };
    });
    const input = {
      type: 'SUPPORT' as const,
      title: reopened ? 'Support ticket reopened' : 'New customer reply',
      body: `${snippet(ticket.subject)} — ${snippet(body)}`,
      data: { ticketId: id, url: `/admin/support/${id}` },
    };
    const assignee = await this.prisma.supportTicket.findUnique({ where: { id }, select: { assignedToId: true } });
    if (assignee?.assignedToId) await this.notifications.notify(assignee.assignedToId, { ...input, push: false });
    else await this.notifications.notifyAdmins('support.manage', input);
    return toTicketDetail(ticket);
  }

  // ── staff ─────────────────────────────────────────────────────────────────
  async adminList(actor: AuthUser, q: AdminTicketsQuery): Promise<Paginated<AdminSupportTicketSummary>> {
    const and: Prisma.SupportTicketWhereInput[] = [];
    if (q.status) and.push({ status: q.status });
    if (q.priority) and.push({ priority: q.priority });
    if (q.assignee === 'unassigned') and.push({ assignedToId: null });
    else if (q.assignee === 'me') and.push({ assignedToId: actor.id });
    else if (q.assignee) and.push({ assignedToId: q.assignee });
    if (q.search) and.push({ OR: searchConditions(q.search) });
    const where: Prisma.SupportTicketWhereInput = and.length ? { AND: and } : {};
    const orderBy: Prisma.SupportTicketOrderByWithRelationInput[] =
      q.sort === 'priority'
        ? [{ priority: 'desc' }, { updatedAt: 'desc' }, { id: 'asc' }]
        : [{ updatedAt: q.sort === 'oldest' ? 'asc' : 'desc' }, { id: 'asc' }];
    const [rows, total] = await Promise.all([
      this.prisma.supportTicket.findMany({ where, include: adminTicketInclude, orderBy, ...skipTake(q) }),
      this.prisma.supportTicket.count({ where }),
    ]);
    return paginated(rows.map(toAdminTicketSummary), total, q);
  }

  async adminDetail(id: string): Promise<AdminSupportTicketDetail> {
    const ticket = await this.prisma.supportTicket.findUnique({ where: { id }, include: adminTicketDetailInclude });
    if (!ticket) throw AppException.notFound('Ticket');
    return toAdminTicketDetail(ticket);
  }

  /** Staff reply (isStaff). OPEN tickets move to IN_PROGRESS. The customer is notified in-app, by push and email. */
  async adminReply(actor: AuthUser, id: string, body: string): Promise<AdminSupportTicketDetail> {
    const { ticket, messageId } = await this.prisma.$transaction(async (tx) => {
      const current = await tx.supportTicket.findUnique({ where: { id }, select: { id: true, status: true } });
      if (!current) throw AppException.notFound('Ticket');
      const message = await tx.supportMessage.create({ data: { ticketId: id, authorId: actor.id, isStaff: true, body } });
      const next = statusAfterStaffReply(current.status);
      const ticket = await tx.supportTicket.update({ where: { id }, data: { status: next, updatedAt: new Date() }, include: adminTicketDetailInclude });
      await this.audit.record(
        {
          action: 'support.reply',
          entityType: 'SupportTicket',
          entityId: id,
          before: { status: current.status },
          after: { status: next, messageId: message.id, length: body.length },
        },
        tx,
      );
      return { ticket, messageId: message.id };
    });
    await this.notifications.notify(ticket.userId, {
      type: 'SUPPORT',
      title: 'RSHUB Support replied to your ticket',
      body: `${snippet(ticket.subject)} — ${snippet(body)}`,
      data: { ticketId: id, messageId, url: `/account/support/${id}` },
      email: renderEmail({
        subject: `Re: ${ticket.subject} [Ticket ${id}]`,
        heading: 'You have a new reply from RSHUB Support',
        paragraphs: [`Hi ${ticket.user.name.split(' ')[0]}, we replied to your support ticket "${ticket.subject}":`, body],
        footerNote: 'Reply from your RSHUB account so the whole conversation stays in one place.',
      }),
    });
    return toAdminTicketDetail(ticket);
  }

  async adminUpdate(actor: AuthUser, id: string, input: AdminTicketUpdateInput): Promise<AdminSupportTicketDetail> {
    const { ticket, before } = await this.prisma.$transaction(async (tx) => {
      const before = await tx.supportTicket.findUnique({ where: { id }, select: { id: true, status: true, priority: true, assignedToId: true } });
      if (!before) throw AppException.notFound('Ticket');
      if (input.assignedToId) {
        const assignee = await tx.user.findFirst({
          where: {
            id: input.assignedToId,
            status: 'ACTIVE',
            roles: { some: { role: { permissions: { some: { permission: { key: 'support.manage' } } } } } },
          },
          select: { id: true },
        });
        if (!assignee) {
          throw AppException.badRequest('Tickets can only be assigned to active staff members who handle support.', SupportErrorCode.INVALID_ASSIGNEE);
        }
      }
      const ticket = await tx.supportTicket.update({
        where: { id },
        data: {
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.assignedToId !== undefined ? { assignedToId: input.assignedToId } : {}),
        },
        include: adminTicketDetailInclude,
      });
      await this.audit.record(
        {
          action: 'support.update',
          entityType: 'SupportTicket',
          entityId: id,
          before: { status: before.status, priority: before.priority, assignedToId: before.assignedToId },
          after: { status: ticket.status, priority: ticket.priority, assignedToId: ticket.assignedToId },
        },
        tx,
      );
      return { ticket, before };
    });

    if (ticket.status !== before.status && (ticket.status === 'RESOLVED' || ticket.status === 'CLOSED')) {
      await this.notifications.notify(ticket.userId, {
        type: 'SUPPORT',
        title: ticket.status === 'RESOLVED' ? 'Your support ticket was resolved' : 'Your support ticket was closed',
        body:
          ticket.status === 'RESOLVED'
            ? `"${snippet(ticket.subject)}" was marked resolved. Reply on the ticket if you still need help.`
            : `"${snippet(ticket.subject)}" was closed.`,
        data: { ticketId: id, url: `/account/support/${id}` },
      });
    }
    if (ticket.assignedToId && ticket.assignedToId !== before.assignedToId && ticket.assignedToId !== actor.id) {
      await this.notifications.notify(ticket.assignedToId, {
        type: 'SUPPORT',
        push: false,
        title: 'Support ticket assigned to you',
        body: `${actor.name} assigned you "${snippet(ticket.subject)}".`,
        data: { ticketId: id, url: `/admin/support/${id}` },
      });
    }
    return toAdminTicketDetail(ticket);
  }
}

function searchConditions(term: string): Prisma.SupportTicketWhereInput[] {
  const t = term.trim();
  const digits = t.replace(/\D/g, '');
  const or: Prisma.SupportTicketWhereInput[] = [
    { id: t },
    { subject: { contains: t, mode: 'insensitive' } },
    { order: { orderNumber: { contains: t, mode: 'insensitive' } } },
    { user: { name: { contains: t, mode: 'insensitive' } } },
    { user: { email: { contains: t, mode: 'insensitive' } } },
  ];
  if (digits.length >= 4) or.push({ user: { phone: { contains: digits.length > 10 ? digits.slice(-10) : digits } } });
  return or;
}
