/**
 * Maker–checker UI rules for payouts (the API enforces them; the UI explains them).
 *  - create: payouts.create; approve: payouts.approve AND not the creator; mark paid: payouts.approve
 *    on APPROVED; cancel: payouts.create on DRAFT / PENDING_APPROVAL / APPROVED.
 */
export type PayoutStatusLike = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'PAID' | 'CANCELLED';

export const CANCELLABLE_PAYOUT_STATUSES: readonly PayoutStatusLike[] = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'];

export interface PayoutActionState {
  approve: { show: boolean; disabledReason: string | null };
  markPaid: boolean;
  cancel: boolean;
  revealBank: boolean;
}

export function payoutActions(
  payout: { status: PayoutStatusLike; createdBy: { id: string } | null; sellerStatus?: string },
  userId: string | null | undefined,
  can: (permission: string) => boolean,
): PayoutActionState {
  const isCreator = !!userId && payout.createdBy?.id === userId;
  const suspended = payout.sellerStatus === 'SUSPENDED';
  return {
    approve: {
      show: payout.status === 'PENDING_APPROVAL' && can('payouts.approve'),
      disabledReason: isCreator
        ? 'You created this payout. A different finance admin must approve it (maker–checker).'
        : suspended
          ? 'This seller is suspended. Reinstate the seller or cancel the payout.'
          : null,
    },
    markPaid: payout.status === 'APPROVED' && can('payouts.approve'),
    cancel: CANCELLABLE_PAYOUT_STATUSES.includes(payout.status) && can('payouts.create'),
    revealBank: payout.status === 'APPROVED' && can('payouts.approve'),
  };
}

/** Bank UTR / NEFT / IMPS / RTGS reference as the API validates it (6–40 letters, digits or -). */
export function isValidUtr(value: string): boolean {
  return /^[A-Z0-9-]{6,40}$/.test(value.trim().toUpperCase());
}
