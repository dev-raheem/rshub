import { describe, expect, it } from 'vitest';
import { bpsToPercentInput, formatBps, paiseToRupeeInput, parsePercentToBps, parseRupeesToPaise, parseSignedInteger, parseWholeNumber, previewDiscount } from './money';

describe('parseRupeesToPaise', () => {
  it('converts exactly without float error', () => {
    expect(parseRupeesToPaise('1499.99')).toBe(149999);
    expect(parseRupeesToPaise('0.29')).toBe(29);
    expect(parseRupeesToPaise('1,23,456.7')).toBe(12345670);
    expect(parseRupeesToPaise('₹ 999')).toBe(99900);
    expect(parseRupeesToPaise('.5')).toBe(50);
    expect(parseRupeesToPaise('10.')).toBe(1000);
  });
  it('rejects invalid input', () => {
    for (const v of ['', ' ', 'abc', '1.234', '-5', '1e3', '.', null, undefined]) expect(parseRupeesToPaise(v as string)).toBeNull();
  });
});

describe('paiseToRupeeInput', () => {
  it('round-trips', () => {
    expect(paiseToRupeeInput(149900)).toBe('1499');
    expect(paiseToRupeeInput(149950)).toBe('1499.50');
    expect(paiseToRupeeInput(5)).toBe('0.05');
    expect(parseRupeesToPaise(paiseToRupeeInput(123457))).toBe(123457);
  });
});

describe('percent / bps', () => {
  it('parses and formats', () => {
    expect(parsePercentToBps('12.5')).toBe(1250);
    expect(parsePercentToBps('10%')).toBe(1000);
    expect(parsePercentToBps('x')).toBeNull();
    expect(bpsToPercentInput(1250)).toBe('12.5');
    expect(bpsToPercentInput(1800)).toBe('18');
    expect(formatBps(5)).toBe('0.05%');
  });
});

describe('integers', () => {
  it('parses whole and signed numbers', () => {
    expect(parseWholeNumber('1,200')).toBe(1200);
    expect(parseWholeNumber('-1')).toBeNull();
    expect(parseWholeNumber('20', 10)).toBeNull();
    expect(parseSignedInteger('-5')).toBe(-5);
    expect(parseSignedInteger('+12')).toBe(12);
    expect(parseSignedInteger('1.5')).toBeNull();
  });
  it('previews discount', () => {
    expect(previewDiscount(79900, 99900)).toBe(20);
    expect(previewDiscount(99900, 99900)).toBe(0);
    expect(previewDiscount(null, 100)).toBe(0);
  });
});
