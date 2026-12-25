import { zId } from '@rshub/shared';
import { z } from 'zod';
import { pageQuerySchema } from '../../common/http/pagination.js';

export const TICKET_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

/** Ticket priority scale stored in SupportTicket.priority. New tickets start at NORMAL (2). */
export const TICKET_PRIORITY = { LOW: 1, NORMAL: 2, HIGH: 3, URGENT: 4 } as const;
export const zPriority = z.number().int().min(TICKET_PRIORITY.LOW).max(TICKET_PRIORITY.URGENT);

export const SupportErrorCode = {
  TICKET_CLOSED: 'TICKET_CLOSED',
  INVALID_ASSIGNEE: 'INVALID_ASSIGNEE',
} as const;

export const messageSchema = z.object({ body: z.string().trim().min(1, 'Write a message').max(4000) });
export type MessageInput = z.infer<typeof messageSchema>;

export const myTicketsQuerySchema = pageQuerySchema.extend({ status: z.enum(TICKET_STATUSES).optional() });
export type MyTicketsQuery = z.infer<typeof myTicketsQuerySchema>;

export const adminTicketsQuerySchema = pageQuerySchema.extend({
  status: z.enum(TICKET_STATUSES).optional(),
  priority: z.coerce.number().int().min(TICKET_PRIORITY.LOW).max(TICKET_PRIORITY.URGENT).optional(),
  /** a staff user id, `me` (the caller) or `unassigned` */
  assignee: z.union([z.literal('me'), z.literal('unassigned'), zId]).optional(),
  /** ticket id, subject, order number, customer name/email/phone */
  search: z.string().trim().min(1).max(120).optional(),
  sort: z.enum(['recent', 'oldest', 'priority']).default('recent'),
});
export type AdminTicketsQuery = z.infer<typeof adminTicketsQuerySchema>;

export const adminTicketUpdateSchema = z
  .object({
    status: z.enum(TICKET_STATUSES).optional(),
    priority: zPriority.optional(),
    /** staff member holding support.manage; null unassigns */
    assignedToId: zId.nullable().optional(),
  })
  .refine((v) => v.status !== undefined || v.priority !== undefined || v.assignedToId !== undefined, 'Nothing to update');
export type AdminTicketUpdateInput = z.infer<typeof adminTicketUpdateSchema>;

/** Customer reply on a ticket: RESOLVED tickets reopen; CLOSED tickets cannot be replied to. */
export function statusAfterCustomerReply(status: TicketStatus): TicketStatus | 'REJECT' {
  if (status === 'CLOSED') return 'REJECT';
  if (status === 'RESOLVED') return 'OPEN';
  return status;
}

/** Staff reply: an OPEN ticket moves to IN_PROGRESS; other statuses are kept. */
export function statusAfterStaffReply(status: TicketStatus): TicketStatus {
  return status === 'OPEN' ? 'IN_PROGRESS' : status;
}
