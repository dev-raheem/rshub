import { adminTicketsQuerySchema, adminTicketUpdateSchema, statusAfterCustomerReply, statusAfterStaffReply } from './support.schemas.js';

describe('support ticket rules', () => {
  it('customer replies reopen resolved tickets and are refused on closed tickets', () => {
    expect(statusAfterCustomerReply('RESOLVED')).toBe('OPEN');
    expect(statusAfterCustomerReply('CLOSED')).toBe('REJECT');
    expect(statusAfterCustomerReply('OPEN')).toBe('OPEN');
    expect(statusAfterCustomerReply('IN_PROGRESS')).toBe('IN_PROGRESS');
  });

  it('staff replies move OPEN tickets to IN_PROGRESS only', () => {
    expect(statusAfterStaffReply('OPEN')).toBe('IN_PROGRESS');
    expect(statusAfterStaffReply('RESOLVED')).toBe('RESOLVED');
    expect(statusAfterStaffReply('CLOSED')).toBe('CLOSED');
  });

  it('validates admin updates and filters', () => {
    expect(adminTicketUpdateSchema.safeParse({}).success).toBe(false);
    expect(adminTicketUpdateSchema.safeParse({ priority: 5 }).success).toBe(false);
    expect(adminTicketUpdateSchema.parse({ assignedToId: null })).toEqual({ assignedToId: null });
    expect(adminTicketsQuerySchema.parse({ priority: '3', assignee: 'me' })).toMatchObject({ priority: 3, assignee: 'me', sort: 'recent', page: 1 });
  });
});
