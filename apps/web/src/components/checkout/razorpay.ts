import type { PaymentInfo } from './payment';

/**
 * Razorpay Checkout.js integration. The script is injected once (CSP already allows
 * checkout.razorpay.com) and only the public key id from the API is used. Payment success is
 * never decided here: callers must POST the handler response to /payments/razorpay/verify.
 */
const RAZORPAY_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

interface RazorpayHandlerResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayFailedResponse {
  error?: { code?: string; description?: string; reason?: string };
}

interface RazorpayInstance {
  open(): void;
  close(): void;
  on(event: 'payment.failed', cb: (res: RazorpayFailedResponse) => void): void;
}

type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

let loader: Promise<RazorpayConstructor> | null = null;

export function loadRazorpay(): Promise<RazorpayConstructor> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Payments can only be started in the browser.'));
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  loader ??= new Promise<RazorpayConstructor>((resolve, reject) => {
    const fail = () => {
      loader = null;
      document.querySelector('script[data-rshub-razorpay]')?.remove();
      reject(new Error('We couldn’t load the secure payment window. Check your connection and try again.'));
    };
    const script = document.createElement('script');
    script.src = RAZORPAY_SRC;
    script.async = true;
    script.dataset.rshubRazorpay = 'true';
    script.onload = () => (window.Razorpay ? resolve(window.Razorpay) : fail());
    script.onerror = fail;
    document.body.appendChild(script);
  });
  return loader;
}

export interface VerifyPayload {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}

export type RazorpayOutcome = { status: 'authorized'; payload: VerifyPayload } | { status: 'dismissed'; failureReason: string | null };

/** Opens Razorpay Checkout and resolves when the customer completes or closes it. */
export async function openRazorpayCheckout(payment: PaymentInfo, onOpen?: () => void): Promise<RazorpayOutcome> {
  const Razorpay = await loadRazorpay();
  return new Promise<RazorpayOutcome>((resolve) => {
    let settled = false;
    let failureReason: string | null = null;
    const rzp = new Razorpay({
      key: payment.keyId,
      order_id: payment.razorpayOrderId,
      amount: payment.amountPaise,
      currency: payment.currency,
      name: payment.name,
      description: payment.description,
      prefill: {
        name: payment.prefill.name,
        ...(payment.prefill.email ? { email: payment.prefill.email } : {}),
        ...(payment.prefill.contact ? { contact: payment.prefill.contact } : {}),
      },
      theme: { color: '#1E4DD8' },
      retry: { enabled: true },
      handler: (res: RazorpayHandlerResponse) => {
        if (settled) return;
        settled = true;
        resolve({
          status: 'authorized',
          payload: { razorpayOrderId: res.razorpay_order_id, razorpayPaymentId: res.razorpay_payment_id, razorpaySignature: res.razorpay_signature },
        });
      },
      modal: {
        confirm_close: true,
        ondismiss: () => {
          if (settled) return;
          settled = true;
          resolve({ status: 'dismissed', failureReason });
        },
      },
    });
    rzp.on('payment.failed', (res) => {
      // Razorpay keeps the window open so the customer can retry; remember why it failed.
      failureReason = res.error?.description ?? res.error?.reason ?? 'The payment could not be completed.';
    });
    rzp.open();
    onOpen?.();
  });
}
