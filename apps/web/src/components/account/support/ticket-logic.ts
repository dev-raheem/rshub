import type { BadgeTone } from '@/components/ui/badge';

export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';

export interface SupportMessageView {
  id: string;
  body: string;
  isStaff: boolean;
  authorName: string;
  createdAt: string;
}

/** GET /support/tickets row (SupportTicketSummary in the support module). */
export interface SupportTicketSummary {
  id: string;
  subject: string;
  status: TicketStatus;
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

export const TICKET_STATUS: Record<TicketStatus, { label: string; tone: BadgeTone; help: string }> = {
  OPEN: { label: 'Open', tone: 'brand', help: 'Waiting for our support team.' },
  IN_PROGRESS: { label: 'In progress', tone: 'warning', help: 'Our team is working on it.' },
  RESOLVED: { label: 'Resolved', tone: 'success', help: 'Marked resolved. Reply if you still need help and we’ll reopen it.' },
  CLOSED: { label: 'Closed', tone: 'neutral', help: 'This ticket is closed. Raise a new ticket if you need more help.' },
};

export const TICKET_FILTERS: { value: '' | TicketStatus; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'OPEN', label: 'Open' },
  { value: 'IN_PROGRESS', label: 'In progress' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'CLOSED', label: 'Closed' },
];

/** Short human reference for a ticket id (last 8 chars, upper-cased). */
export function ticketRef(id: string): string {
  return `#${id.slice(-8).toUpperCase()}`;
}

export function canReply(status: TicketStatus): boolean {
  return status !== 'CLOSED';
}

/** Group consecutive messages by calendar day (IST) for the thread view. */
export function groupByDay<T extends { createdAt: string }>(messages: readonly T[]): { day: string; items: T[] }[] {
  const fmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  const out: { day: string; items: T[] }[] = [];
  for (const m of messages) {
    const day = fmt.format(new Date(m.createdAt));
    const last = out.at(-1);
    if (last && last.day === day) last.items.push(m);
    else out.push({ day, items: [m] });
  }
  return out;
}
