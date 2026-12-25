import {
  addIstDays,
  csvCell,
  dateRangeQuerySchema,
  istDateString,
  istDayStart,
  istDaysBetween,
  optionalIstRange,
  paiseToRupeeString,
  RangeTooLargeError,
  ratioBps,
  resolveIstRange,
  startOfIstDay,
  toCsv,
} from './finance-utils.js';

describe('IST day helpers', () => {
  it('maps UTC instants to IST calendar days (UTC+05:30)', () => {
    expect(istDateString(new Date('2026-12-24T18:29:59.999Z'))).toBe('2026-12-24');
    expect(istDateString(new Date('2026-12-24T18:30:00.000Z'))).toBe('2026-12-25');
  });

  it('istDayStart is 00:00 IST, i.e. 18:30 UTC of the previous day', () => {
    expect(istDayStart('2026-12-25').toISOString()).toBe('2026-12-24T18:30:00.000Z');
    expect(startOfIstDay(new Date('2026-12-25T10:00:00Z')).toISOString()).toBe('2026-12-24T18:30:00.000Z');
  });

  it('adds days across month/year boundaries and lists inclusive ranges', () => {
    expect(addIstDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addIstDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(istDaysBetween('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(istDaysBetween('2026-12-30', '2026-12-30')).toEqual(['2026-12-30']);
  });
});

describe('resolveIstRange', () => {
  const now = new Date('2026-12-25T06:00:00Z'); // 11:30 IST on 25 Dec

  it('defaults to the last N IST days ending today', () => {
    const r = resolveIstRange({}, { defaultDays: 30, now });
    expect(r.from).toBe('2026-11-26');
    expect(r.to).toBe('2026-12-25');
    expect(r.start.toISOString()).toBe('2026-11-25T18:30:00.000Z');
    expect(r.endExclusive.toISOString()).toBe('2026-12-25T18:30:00.000Z');
  });

  it('uses from..today when only from is given, and to-29..to when only to is given', () => {
    expect(resolveIstRange({ from: '2026-12-01' }, { now })).toMatchObject({ from: '2026-12-01', to: '2026-12-25' });
    expect(resolveIstRange({ to: '2026-06-30' }, { now })).toMatchObject({ from: '2026-06-01', to: '2026-06-30' });
    // a future `from` never produces an inverted range
    expect(resolveIstRange({ from: '2027-01-05' }, { now })).toMatchObject({ from: '2027-01-05', to: '2027-01-05' });
  });

  it('rejects ranges longer than maxDays', () => {
    expect(() => resolveIstRange({ from: '2025-01-01', to: '2026-12-31' }, { maxDays: 366 })).toThrow(RangeTooLargeError);
    expect(() => resolveIstRange({ from: '2026-01-01', to: '2027-01-01' }, { maxDays: 366 })).not.toThrow();
  });
});

describe('optionalIstRange', () => {
  it('only constrains supplied bounds', () => {
    expect(optionalIstRange({})).toBeUndefined();
    expect(optionalIstRange({ from: '2026-12-01' })).toEqual({ gte: new Date('2026-11-30T18:30:00.000Z') });
    expect(optionalIstRange({ to: '2026-12-01' })).toEqual({ lt: new Date('2026-12-01T18:30:00.000Z') });
  });
});

describe('dateRangeQuerySchema', () => {
  it('accepts real dates and rejects malformed or inverted ranges', () => {
    expect(dateRangeQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-31' }).success).toBe(true);
    expect(dateRangeQuerySchema.safeParse({}).success).toBe(true);
    expect(dateRangeQuerySchema.safeParse({ from: '2026-02-30' }).success).toBe(false);
    expect(dateRangeQuerySchema.safeParse({ from: '01-12-2026' }).success).toBe(false);
    expect(dateRangeQuerySchema.safeParse({ from: '2026-12-31', to: '2026-12-01' }).success).toBe(false);
  });
});

describe('money / ratios', () => {
  it('formats paise as rupees with two decimals', () => {
    expect(paiseToRupeeString(0)).toBe('0.00');
    expect(paiseToRupeeString(5)).toBe('0.05');
    expect(paiseToRupeeString(123456)).toBe('1234.56');
    expect(paiseToRupeeString(-5)).toBe('-0.05');
    expect(paiseToRupeeString(-100_000)).toBe('-1000.00');
  });

  it('computes integer basis-point ratios, 0 on an empty base', () => {
    expect(ratioBps(1, 4)).toBe(2500);
    expect(ratioBps(1, 3)).toBe(3333);
    expect(ratioBps(5, 0)).toBe(0);
  });
});

describe('CSV', () => {
  it('quotes separators/quotes/newlines and neutralises formula injection', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+91 98765')).toBe("'+91 98765");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell('-12.50')).toBe('-12.50');
    expect(csvCell(-3)).toBe('-3');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(new Date('2026-12-25T00:00:00Z'))).toBe('2026-12-25T00:00:00.000Z');
  });

  it('builds a BOM-prefixed CRLF document', () => {
    const csv = toCsv(['a', 'b'], [[1, 'x'], [2, null]]);
    expect(csv).toBe('\uFEFFa,b\r\n1,x\r\n2,\r\n');
  });
});
