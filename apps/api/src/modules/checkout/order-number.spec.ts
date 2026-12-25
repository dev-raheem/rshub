import { formatOrderNumber, isValidOrderNumber, istDayKey, luhnCheckDigit } from './order-number.js';

describe('order numbers', () => {
  it('uses the IST calendar day', () => {
    // 2026-12-24 19:00 UTC is already 25 Dec 00:30 in India
    expect(istDayKey(new Date('2026-12-24T19:00:00Z'))).toBe('261225');
    expect(istDayKey(new Date('2026-12-24T18:29:59Z'))).toBe('261224');
    expect(istDayKey(new Date('2027-01-01T05:00:00Z'))).toBe('270101');
  });

  it('computes standard Luhn check digits', () => {
    expect(luhnCheckDigit('7992739871')).toBe('3');
    expect(luhnCheckDigit('0')).toBe('0');
    expect(() => luhnCheckDigit('12a')).toThrow();
  });

  it('formats RS + YYMMDD + 5-digit sequence + check digit', () => {
    const n = formatOrderNumber('261225', 1);
    expect(n).toMatch(/^RS26122500001\d$/);
    expect(isValidOrderNumber(n)).toBe(true);
    expect(formatOrderNumber('261225', 123_456)).toMatch(/^RS261225123456\d$/);
    expect(() => formatOrderNumber('2612', 1)).toThrow();
    expect(() => formatOrderNumber('261225', 0)).toThrow();
  });

  it('detects single-digit typos and transpositions of adjacent digits', () => {
    const n = formatOrderNumber('261225', 42);
    const typo = n.slice(0, 10) + String((Number(n[10]) + 1) % 10) + n.slice(11);
    expect(isValidOrderNumber(typo)).toBe(false);
    const digits = n.slice(2);
    const i = digits.split('').findIndex((c, k) => k < digits.length - 2 && c !== digits[k + 1]);
    const swapped = digits.slice(0, i) + digits[i + 1] + digits[i] + digits.slice(i + 2);
    expect(isValidOrderNumber(`RS${swapped}`)).toBe(false);
    expect(isValidOrderNumber('rs' + digits)).toBe(true);
    expect(isValidOrderNumber('RS123')).toBe(false);
  });
});
