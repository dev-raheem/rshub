/** Shapes of /support/tickets responses (apps/api/src/modules/support/support-dto.ts). */
export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';

export interface SupportMessageView {
  id: string;
  body: string;
  isStaff: boolean;
  authorName: string;
  createdAt: string;
}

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
