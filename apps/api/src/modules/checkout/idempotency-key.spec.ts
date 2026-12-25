import { AppException } from '../../common/errors/app-exception.js';
import { parseIdempotencyKey } from './checkout.service.js';

describe('parseIdempotencyKey', () => {
  it('accepts 8–100 visible ASCII characters (trimmed)', () => {
    expect(parseIdempotencyKey('  0b6f1c2e-9d1a-4f7e-8a43-1f0c2d3e4b5a ')).toBe('0b6f1c2e-9d1a-4f7e-8a43-1f0c2d3e4b5a');
    expect(parseIdempotencyKey('abcdefgh')).toBe('abcdefgh');
    expect(parseIdempotencyKey(['first-key-123', 'second'])).toBe('first-key-123');
    expect(parseIdempotencyKey('x'.repeat(100))).toHaveLength(100);
  });

  it.each([undefined, '', 'short', 'x'.repeat(101), 'has space inside', 'ünïcödé-key'])('rejects %j with 400 IDEMPOTENCY_KEY_INVALID', (value) => {
    try {
      parseIdempotencyKey(value as string | undefined);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(AppException);
      expect((err as AppException).getStatus()).toBe(400);
      expect((err as AppException).code).toBe('IDEMPOTENCY_KEY_INVALID');
    }
  });
});
