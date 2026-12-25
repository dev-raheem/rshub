import { Injectable, Logger } from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception.js';
import { AppConfig } from '../../config/app-config.js';
import { OrderErrorCode } from './payment-errors.js';

/**
 * Injection token for the Razorpay gateway. Services inject `@Inject(RAZORPAY_GATEWAY)`; e2e tests
 * fetch the instance with `app.get(RAZORPAY_GATEWAY)` and replace its methods with an in-memory fake,
 * so Razorpay is never called from tests.
 */
export const RAZORPAY_GATEWAY = Symbol('RAZORPAY_GATEWAY');

export type RazorpayNotes = Record<string, string>;

export interface RazorpayOrder {
  id: string;
  entity: 'order';
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt: string | null;
  status: 'created' | 'attempted' | 'paid';
  notes: RazorpayNotes | unknown[];
  created_at: number;
}

export type RazorpayPaymentStatus = 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';

export interface RazorpayPayment {
  id: string;
  entity: 'payment';
  amount: number;
  currency: string;
  status: RazorpayPaymentStatus;
  order_id: string | null;
  method: string | null;
  captured: boolean;
  amount_refunded?: number;
  error_code?: string | null;
  error_description?: string | null;
  notes?: RazorpayNotes | unknown[];
  created_at?: number;
}

export interface RazorpayRefund {
  id: string;
  entity: 'refund';
  payment_id: string;
  amount: number;
  currency: string;
  status: 'pending' | 'processed' | 'failed';
  notes?: RazorpayNotes | unknown[];
  receipt?: string | null;
  created_at?: number;
}

interface RazorpayCollection<T> {
  entity: 'collection';
  count: number;
  items: T[];
}

/**
 * A failed Razorpay call. Surfaces to clients as 502 PAYMENT_GATEWAY_ERROR with a generic message;
 * the provider's code/description are kept on the error for logs and refund failure reasons.
 * Never contains credentials.
 */
export class RazorpayApiError extends AppException {
  constructor(
    message: string,
    /** HTTP status from Razorpay, or null for network errors / timeouts */
    readonly httpStatus: number | null,
    readonly providerCode: string | null,
    readonly providerDescription: string | null,
  ) {
    super(502, OrderErrorCode.PAYMENT_GATEWAY_ERROR, message);
    this.name = 'RazorpayApiError';
  }

  /** The request may or may not have been applied by Razorpay (timeout, network error, 5xx). */
  get ambiguous(): boolean {
    return this.httpStatus === null || this.httpStatus >= 500;
  }
}

const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * Minimal Razorpay REST client (fetch + HTTP Basic auth with RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET).
 * Every method throws AppException.notConfigured('Razorpay') when credentials are missing.
 */
@Injectable()
export class RazorpayGateway {
  private readonly logger = new Logger(RazorpayGateway.name);

  constructor(private readonly config: AppConfig) {}

  get isConfigured(): boolean {
    return !!(this.config.env.RAZORPAY_KEY_ID && this.config.env.RAZORPAY_KEY_SECRET);
  }

  /** Public key id for Razorpay Checkout (safe to send to clients). */
  get keyId(): string {
    return this.config.env.RAZORPAY_KEY_ID;
  }

  createOrder(input: { amountPaise: number; receipt: string; notes?: RazorpayNotes }): Promise<RazorpayOrder> {
    return this.request<RazorpayOrder>('POST', '/orders', {
      amount: input.amountPaise,
      currency: 'INR',
      receipt: input.receipt.slice(0, 40),
      notes: input.notes ?? {},
    });
  }

  fetchPayment(paymentId: string): Promise<RazorpayPayment> {
    return this.request<RazorpayPayment>('GET', `/payments/${encodeURIComponent(paymentId)}`);
  }

  capturePayment(paymentId: string, amountPaise: number, currency = 'INR'): Promise<RazorpayPayment> {
    return this.request<RazorpayPayment>('POST', `/payments/${encodeURIComponent(paymentId)}/capture`, { amount: amountPaise, currency });
  }

  async fetchOrderPayments(orderId: string): Promise<RazorpayPayment[]> {
    const res = await this.request<RazorpayCollection<RazorpayPayment>>('GET', `/orders/${encodeURIComponent(orderId)}/payments`);
    return res.items ?? [];
  }

  createRefund(
    paymentId: string,
    input: { amountPaise: number; notes?: RazorpayNotes; receipt?: string; speed?: 'normal' | 'optimum' },
  ): Promise<RazorpayRefund> {
    return this.request<RazorpayRefund>('POST', `/payments/${encodeURIComponent(paymentId)}/refund`, {
      amount: input.amountPaise,
      speed: input.speed ?? 'normal',
      notes: input.notes ?? {},
      ...(input.receipt ? { receipt: input.receipt.slice(0, 40) } : {}),
    });
  }

  fetchRefund(refundId: string): Promise<RazorpayRefund> {
    return this.request<RazorpayRefund>('GET', `/refunds/${encodeURIComponent(refundId)}`);
  }

  /** All refunds of a payment (used to adopt a refund created by an earlier, timed-out attempt). */
  async fetchPaymentRefunds(paymentId: string): Promise<RazorpayRefund[]> {
    const res = await this.request<RazorpayCollection<RazorpayRefund>>('GET', `/payments/${encodeURIComponent(paymentId)}/refunds`);
    return res.items ?? [];
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<T> {
    if (!this.isConfigured) throw AppException.notConfigured('Razorpay');
    const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_API_BASE } = this.config.env;
    const url = `${RAZORPAY_API_BASE.replace(/\/+$/, '')}${path}`;
    const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const e = err as Error;
      const timedOut = e.name === 'TimeoutError' || e.name === 'AbortError';
      this.logger.warn(`Razorpay ${method} ${path} ${timedOut ? 'timed out' : `failed: ${e.message}`}`);
      throw new RazorpayApiError(
        timedOut ? 'The payment gateway did not respond in time. Please try again.' : 'The payment gateway is unreachable right now. Please try again.',
        null,
        timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
        timedOut ? 'Request to Razorpay timed out' : 'Network error talking to Razorpay',
      );
    }

    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const error = (json as { error?: { code?: string; description?: string } } | null)?.error;
      const code = typeof error?.code === 'string' ? error.code : null;
      const description = typeof error?.description === 'string' ? error.description.slice(0, 300) : null;
      this.logger.warn(`Razorpay ${method} ${path} → ${res.status} ${code ?? ''} ${description ?? ''}`.trim());
      throw new RazorpayApiError(
        res.status >= 500 ? 'The payment gateway is having trouble right now. Please try again.' : 'The payment gateway rejected the request.',
        res.status,
        code,
        description,
      );
    }
    if (json === null || typeof json !== 'object') {
      throw new RazorpayApiError('The payment gateway returned an unexpected response.', res.status, 'BAD_RESPONSE', 'Non-JSON response from Razorpay');
    }
    return json as T;
  }
}
