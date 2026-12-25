'use client';

import type { OrderDetail } from '@rshub/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { friendlyError } from '../account/errors';
import type { PaymentInfo } from './payment';
import { openRazorpayCheckout } from './razorpay';

/** POST /payments/razorpay/verify response (apps/api payments.service.ts PaymentVerifyResponse). */
export interface PaymentVerifyResponse {
  status: 'CONFIRMED' | 'REFUND_INITIATED';
  message: string;
  order: OrderDetail;
}

export type PaymentPhase = 'idle' | 'opening' | 'awaiting' | 'verifying';

/**
 * Razorpay Checkout → server verification → navigation. Success is decided ONLY by the verify
 * response; a closed/failed window sends the customer to /pay/[orderId] to retry.
 */
export function useRazorpayPayment() {
  const router = useRouter();
  const qc = useQueryClient();
  const [phase, setPhase] = useState<PaymentPhase>('idle');

  async function pay(orderId: string, payment: PaymentInfo, opts: { onDismissed?: (reason: string | null) => void } = {}): Promise<'confirmed' | 'refund' | 'dismissed' | 'error'> {
    setPhase('opening');
    try {
      const outcome = await openRazorpayCheckout(payment, () => setPhase('awaiting'));
      if (outcome.status === 'dismissed') {
        setPhase('idle');
        if (opts.onDismissed) opts.onDismissed(outcome.failureReason);
        else router.push(`/pay/${orderId}${outcome.failureReason ? `?failed=${encodeURIComponent(outcome.failureReason)}` : ''}`);
        return 'dismissed';
      }
      setPhase('verifying');
      const res = await api<PaymentVerifyResponse>('/payments/razorpay/verify', { method: 'POST', body: outcome.payload });
      void qc.invalidateQueries({ queryKey: ['orders'] });
      void qc.invalidateQueries({ queryKey: ['cart'] });
      if (res.status === 'CONFIRMED') {
        router.replace(`/orders/${orderId}/success`);
        return 'confirmed';
      }
      toast.info(res.message);
      router.replace(`/account/orders/${orderId}`);
      return 'refund';
    } catch (err) {
      setPhase('idle');
      toast.error(friendlyError(err, 'We couldn’t confirm your payment. If money was deducted it will be confirmed or refunded automatically.'));
      return 'error';
    }
  }

  return { pay, phase, busy: phase !== 'idle' };
}
