import { amountInWords, numberToIndianWords } from './amount-in-words.js';
import { formatInvoiceNumber, fyCode, INVOICE_NUMBER_MAX_LENGTH, parseInvoiceNumber, sellerCodeCandidates } from './invoice-number.js';

describe('invoice numbers', () => {
  it('formats <FY>-<code>-<seq> within 16 characters', () => {
    expect(fyCode('2026-27')).toBe('2627');
    expect(fyCode('2099-00')).toBe('9900');
    const n = formatInvoiceNumber('2026-27', 'ACME', 42);
    expect(n).toBe('2627-ACME-000042');
    expect(n.length).toBeLessThanOrEqual(INVOICE_NUMBER_MAX_LENGTH);
    expect(formatInvoiceNumber('2026-27', 'ACM', 999_999)).toBe('2627-ACM-999999');
    expect(parseInvoiceNumber('2627-ACME-000042')).toEqual({ fy: '2627', code: 'ACME', sequence: 42 });
    expect(parseInvoiceNumber('nope')).toBeNull();
  });

  it('rejects out-of-range sequences and bad codes', () => {
    expect(() => formatInvoiceNumber('2026-27', 'ACME', 0)).toThrow();
    expect(() => formatInvoiceNumber('2026-27', 'ACME', 1_000_000)).toThrow();
    expect(() => formatInvoiceNumber('2026-27', 'acme', 1)).toThrow();
    expect(() => formatInvoiceNumber('2026-27', 'ACMEX', 1)).toThrow();
    expect(() => fyCode('2026')).toThrow();
  });

  it('produces readable, unique seller code candidates with hash fallbacks', () => {
    const c = sellerCodeCandidates({ id: 'cuid123', slug: 'acme-traders' });
    expect(c[0]).toBe('ACME');
    expect(c[1]).toBe('ACM');
    expect(c).toContain('ACM7');
    expect(new Set(c).size).toBe(c.length);
    expect(c.length).toBeGreaterThan(60);
    expect(c.every((x) => /^[A-Z0-9]{3,4}$/.test(x))).toBe(true);
    // short/odd slugs still get hash codes, deterministically
    const d1 = sellerCodeCandidates({ id: 'abc', slug: '--' });
    expect(d1.length).toBeGreaterThan(50);
    expect(d1).toEqual(sellerCodeCandidates({ id: 'abc', slug: '--' }));
  });
});

describe('amount in words (Indian numbering)', () => {
  it('spells whole numbers with lakh and crore', () => {
    expect(numberToIndianWords(0)).toBe('Zero');
    expect(numberToIndianWords(7)).toBe('Seven');
    expect(numberToIndianWords(15)).toBe('Fifteen');
    expect(numberToIndianWords(40)).toBe('Forty');
    expect(numberToIndianWords(99)).toBe('Ninety Nine');
    expect(numberToIndianWords(100)).toBe('One Hundred');
    expect(numberToIndianWords(1001)).toBe('One Thousand One');
    expect(numberToIndianWords(14_999)).toBe('Fourteen Thousand Nine Hundred Ninety Nine');
    expect(numberToIndianWords(100_000)).toBe('One Lakh');
    expect(numberToIndianWords(1_234_567)).toBe('Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven');
    expect(numberToIndianWords(10_000_000)).toBe('One Crore');
    expect(numberToIndianWords(1_23_45_67_890)).toBe('One Hundred Twenty Three Crore Forty Five Lakh Sixty Seven Thousand Eight Hundred Ninety');
  });

  it('formats rupees and paise', () => {
    expect(amountInWords(12_345_678)).toBe('Indian Rupees One Lakh Twenty Three Thousand Four Hundred Fifty Six and Seventy Eight Paise Only');
    expect(amountInWords(1_499_900)).toBe('Indian Rupees Fourteen Thousand Nine Hundred Ninety Nine Only');
    expect(amountInWords(50)).toBe('Indian Rupees Zero and Fifty Paise Only');
    expect(() => amountInWords(-1)).toThrow();
    expect(() => amountInWords(1.5)).toThrow();
  });
});
