import { AppException } from '../../common/errors/app-exception.js';
import { addDays, dayCount, isValidDate, istDate, istDayStartUtc, monthCount, parseBound, resolveRange } from './ist-dates.js';

describe('IST date helpers', () => {
  it('maps instants to IST calendar days across the 18:30 UTC boundary', () => {
    expect(istDate(new Date('2026-03-10T18:29:59.999Z'))).toBe('2026-03-10');
    expect(istDate(new Date('2026-03-10T18:30:00.000Z'))).toBe('2026-03-11');
  });

  it('computes IST midnight in UTC', () => {
    expect(istDayStartUtc('2026-03-11').toISOString()).toBe('2026-03-10T18:30:00.000Z');
    expect(istDayStartUtc('2026-01-01').toISOString()).toBe('2025-12-31T18:30:00.000Z');
  });

  it('validates calendar dates', () => {
    expect(isValidDate('2026-02-28')).toBe(true);
    expect(isValidDate('2026-02-29')).toBe(false);
    expect(isValidDate('2028-02-29')).toBe(true);
    expect(isValidDate('26-02-01')).toBe(false);
  });

  it('adds days and counts ranges', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(dayCount('2026-03-01', '2026-03-01')).toBe(1);
    expect(dayCount('2026-03-01', '2026-03-31')).toBe(31);
    expect(monthCount('2026-01-31', '2026-02-01')).toBe(2);
    expect(monthCount('2025-12-15', '2026-12-15')).toBe(13);
  });

  it('resolves default and explicit ranges', () => {
    const now = new Date('2026-03-10T20:00:00Z'); // 2026-03-11 01:30 IST
    expect(resolveRange({}, { now })).toEqual({ from: '2026-02-10', to: '2026-03-11' });
    expect(resolveRange({ from: '2026-03-01' }, { now })).toEqual({ from: '2026-03-01', to: '2026-03-11' });
    expect(resolveRange({ to: '2026-01-31' }, { now })).toEqual({ from: '2026-01-02', to: '2026-01-31' });
  });

  it('rejects inverted or oversized ranges with INVALID_DATE_RANGE', () => {
    const err = (fn: () => unknown) => {
      try {
        fn();
      } catch (e) {
        return (e as AppException).code;
      }
      return null;
    };
    expect(err(() => resolveRange({ from: '2026-03-02', to: '2026-03-01' }))).toBe('INVALID_DATE_RANGE');
    expect(err(() => resolveRange({ from: '2025-01-01', to: '2026-03-01' }, { granularity: 'day', maxBuckets: 366 }))).toBe('INVALID_DATE_RANGE');
    expect(err(() => resolveRange({ from: '2025-01-01', to: '2026-03-01' }, { granularity: 'month', maxBuckets: 120 }))).toBeNull();
  });

  it('parses audit filter bounds as IST days (to = exclusive next midnight) or ISO instants', () => {
    expect(parseBound('2026-03-11', 'from').toISOString()).toBe('2026-03-10T18:30:00.000Z');
    expect(parseBound('2026-03-11', 'to').toISOString()).toBe('2026-03-11T18:30:00.000Z');
    expect(parseBound('2026-03-11T05:00:00Z', 'to').toISOString()).toBe('2026-03-11T05:00:00.000Z');
  });
});
