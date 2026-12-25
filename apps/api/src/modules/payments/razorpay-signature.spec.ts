import { createHmac } from 'node:crypto';
import { hmacSha256Hex, timingSafeEqualStr, verifyCheckoutSignature, verifyWebhookSignature } from './razorpay-signature.js';

const sign = (payload: string, secret: string) => createHmac('sha256', secret).update(payload).digest('hex');

describe('Razorpay signatures', () => {
  it('verifies the checkout signature over "order_id|payment_id"', () => {
    const sig = sign('order_A|pay_B', 'secret');
    expect(verifyCheckoutSignature('order_A', 'pay_B', sig, 'secret')).toBe(true);
    expect(verifyCheckoutSignature('order_A', 'pay_B', sig.toUpperCase(), 'secret')).toBe(true);
    expect(verifyCheckoutSignature('order_A', 'pay_C', sig, 'secret')).toBe(false);
    expect(verifyCheckoutSignature('order_A', 'pay_B', sig, 'other')).toBe(false);
    expect(verifyCheckoutSignature('order_A', 'pay_B', '', 'secret')).toBe(false);
    expect(verifyCheckoutSignature('order_A', 'pay_B', sig, '')).toBe(false);
  });

  it('verifies webhook signatures over the exact raw body', () => {
    const body = Buffer.from('{"event":"payment.captured","x":1}');
    const sig = hmacSha256Hex(body, 'whsec');
    expect(verifyWebhookSignature(body, sig, 'whsec')).toBe(true);
    // re-serialised JSON with different whitespace must fail
    expect(verifyWebhookSignature(Buffer.from('{"event": "payment.captured","x":1}'), sig, 'whsec')).toBe(false);
    expect(verifyWebhookSignature(body, undefined, 'whsec')).toBe(false);
    expect(verifyWebhookSignature(Buffer.alloc(0), sig, 'whsec')).toBe(false);
  });

  it('compares in constant time and handles length mismatches', () => {
    expect(timingSafeEqualStr('abc', 'abc')).toBe(true);
    expect(timingSafeEqualStr('abc', 'abd')).toBe(false);
    expect(timingSafeEqualStr('abc', 'abcd')).toBe(false);
  });
});
