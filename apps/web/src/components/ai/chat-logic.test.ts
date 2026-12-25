import { describe, expect, it } from 'vitest';
import { aiErrorText, isStaleConversation, restoreMessages } from './chat-logic';

describe('shopping assistant logic', () => {
  it('maps API failures to friendly text', () => {
    expect(aiErrorText(503, 'INTEGRATION_NOT_CONFIGURED', 'x')).toMatch(/not available right now/);
    expect(aiErrorText(429, 'RATE_LIMITED', 'x')).toMatch(/too quickly/);
    expect(aiErrorText(500, 'ERROR', 'Server error')).toBe('Server error');
  });

  it('detects stale conversations', () => {
    expect(isStaleConversation(404)).toBe(true);
    expect(isStaleConversation(500)).toBe(false);
  });

  it('restores only valid stored messages', () => {
    const out = restoreMessages([{ id: '1', role: 'user', text: 'hi' }, { id: '2', role: 'error', text: 'x' }, { bad: true }, 'x']);
    expect(out).toEqual([{ id: '1', role: 'user', text: 'hi' }]);
    expect(restoreMessages(null)).toEqual([]);
  });
});
