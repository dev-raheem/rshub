import type { Prisma } from '../../generated/prisma/client.js';
import type { TicketStatus } from './support.schemas.js';

/** Display name used for staff messages in customer-facing views (staff identities stay internal). */
export const STAFF_DISPLAY_NAME = 'RSHUB Support';

export interface SupportMessageView {
  id: string;
  body: string;
  isStaff: boolean;
  /** customer's name, or "RSHUB Support" for staff replies (customer views) */
  authorName: string;
  createdAt: string;
}

export interface SupportTicketSummary {
  id: string;
  subject: string;
  status: TicketStatus;
  /** 1 LOW, 2 NORMAL, 3 HIGH, 4 URGENT */
  priority: number;
  order: { id: string; orderNumber: string } | null;
  messageCount: number;
  lastMessage: { body: string; isStaff: boolean; createdAt: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupportTicketDetail extends SupportTicketSummary {
  messages: SupportMessageView[];
}

export interface AdminSupportMessageView extends SupportMessageView {
  author: { id: string; name: string; email: string | null } | null;
}

export interface AdminSupportTicketSummary extends SupportTicketSummary {
  customer: { id: string; name: string; email: string | null; phone: string | null; status: string };
  assignedTo: { id: string; name: string; email: string | null } | null;
  /** set when the ticket was escalated from the AI support assistant */
  aiConversationId: string | null;
}

export interface AdminSupportTicketDetail extends AdminSupportTicketSummary {
  order: { id: string; orderNumber: string; status: string; paymentMethod: string; paymentStatus: string; totalPaise: number; placedAt: string } | null;
  messages: AdminSupportMessageView[];
}

export const ticketSummaryInclude = {
  order: { select: { id: true, orderNumber: true } },
  _count: { select: { messages: true } },
  messages: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1, select: { body: true, isStaff: true, createdAt: true } },
} satisfies Prisma.SupportTicketInclude;

export const ticketDetailInclude = {
  order: { select: { id: true, orderNumber: true } },
  _count: { select: { messages: true } },
  user: { select: { name: true } },
  messages: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, body: true, isStaff: true, createdAt: true, author: { select: { name: true } } },
  },
} satisfies Prisma.SupportTicketInclude;

const personSelect = { id: true, name: true, email: true } as const;

export const adminTicketInclude = {
  ...ticketSummaryInclude,
  user: { select: { id: true, name: true, email: true, phone: true, status: true } },
  assignedTo: { select: personSelect },
} satisfies Prisma.SupportTicketInclude;

export const adminTicketDetailInclude = {
  _count: { select: { messages: true } },
  user: { select: { id: true, name: true, email: true, phone: true, status: true } },
  assignedTo: { select: personSelect },
  order: { select: { id: true, orderNumber: true, status: true, paymentMethod: true, paymentStatus: true, totalPaise: true, placedAt: true } },
  messages: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, body: true, isStaff: true, createdAt: true, author: { select: personSelect } },
  },
} satisfies Prisma.SupportTicketInclude;

type SummaryRow = Prisma.SupportTicketGetPayload<{ include: typeof ticketSummaryInclude }>;
type DetailRow = Prisma.SupportTicketGetPayload<{ include: typeof ticketDetailInclude }>;
type AdminRow = Prisma.SupportTicketGetPayload<{ include: typeof adminTicketInclude }>;
type AdminDetailRow = Prisma.SupportTicketGetPayload<{ include: typeof adminTicketDetailInclude }>;

const PREVIEW_CHARS = 160;
const preview = (s: string) => (s.length > PREVIEW_CHARS ? `${s.slice(0, PREVIEW_CHARS - 1)}…` : s);

function base(t: {
  id: string; subject: string; status: TicketStatus; priority: number; createdAt: Date; updatedAt: Date; _count: { messages: number };
}): Omit<SupportTicketSummary, 'order' | 'lastMessage'> {
  return {
    id: t.id,
    subject: t.subject,
    status: t.status,
    priority: t.priority,
    messageCount: t._count.messages,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

export function toTicketSummary(t: SummaryRow): SupportTicketSummary {
  const last = t.messages[0];
  return {
    ...base(t),
    order: t.order,
    lastMessage: last ? { body: preview(last.body), isStaff: last.isStaff, createdAt: last.createdAt.toISOString() } : null,
  };
}

export function toTicketDetail(t: DetailRow): SupportTicketDetail {
  const last = t.messages.at(-1);
  return {
    ...base(t),
    order: t.order,
    lastMessage: last ? { body: preview(last.body), isStaff: last.isStaff, createdAt: last.createdAt.toISOString() } : null,
    messages: t.messages.map((m) => ({
      id: m.id,
      body: m.body,
      isStaff: m.isStaff,
      authorName: m.isStaff ? STAFF_DISPLAY_NAME : (m.author?.name ?? t.user.name),
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export function toAdminTicketSummary(t: AdminRow): AdminSupportTicketSummary {
  return {
    ...toTicketSummary(t),
    customer: t.user,
    assignedTo: t.assignedTo,
    aiConversationId: t.aiConversationId,
  };
}

export function toAdminTicketDetail(t: AdminDetailRow): AdminSupportTicketDetail {
  const last = t.messages.at(-1);
  return {
    ...base(t),
    lastMessage: last ? { body: preview(last.body), isStaff: last.isStaff, createdAt: last.createdAt.toISOString() } : null,
    customer: t.user,
    assignedTo: t.assignedTo,
    aiConversationId: t.aiConversationId,
    order: t.order ? { ...t.order, placedAt: t.order.placedAt.toISOString() } : null,
    messages: t.messages.map((m) => ({
      id: m.id,
      body: m.body,
      isStaff: m.isStaff,
      authorName: m.author?.name ?? (m.isStaff ? STAFF_DISPLAY_NAME : t.user.name),
      author: m.author,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}
