import { describe, expect, it } from 'vitest';
import { compactINR, pctFromBps, plural } from './format';

describe('format', () => {
  it('compacts rupees', () => {
    expect(compactINR(12345600)).toBe('₹1.2L');
    expect(compactINR(150000)).toBe('₹1.5K');
    expect(compactINR(25000000000)).toBe('₹25Cr');
    expect(compactINR(9900)).toBe('₹99');
  });
  it('formats percentages and plurals', () => {
    expect(pctFromBps(1250)).toBe('12.5%');
    expect(pctFromBps(0)).toBe('0.0%');
    expect(plural(1, 'order')).toBe('1 order');
    expect(plural(1200, 'order')).toBe('1,200 orders');
  });
});
