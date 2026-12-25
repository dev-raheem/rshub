import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/** Lower-case hex HMAC-SHA256. */
export function hmacSha256Hex(payload: string | Buffer, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

export function sha256Hex(payload: string | Buffer): string {
  return createHash('sha256').update(payload).digest('hex');
}

/** Constant-time comparison of two strings (false when lengths differ). */
export function timingSafeEqualStr(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/**
 * Razorpay Checkout success handler signature:
 * HMAC_SHA256(razorpay_order_id + "|" + razorpay_payment_id, key_secret), hex encoded.
 */
export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string, keySecret: string): boolean {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const expected = hmacSha256Hex(`${orderId}|${paymentId}`, keySecret);
  return timingSafeEqualStr(expected, signature.trim().toLowerCase());
}

/** Razorpay webhook signature: X-Razorpay-Signature = HMAC_SHA256(raw request body, webhook secret). */
export function verifyWebhookSignature(rawBody: Buffer, signature: string | undefined, webhookSecret: string): boolean {
  if (!signature || !webhookSecret || rawBody.length === 0) return false;
  const expected = hmacSha256Hex(rawBody, webhookSecret);
  return timingSafeEqualStr(expected, signature.trim().toLowerCase());
}
