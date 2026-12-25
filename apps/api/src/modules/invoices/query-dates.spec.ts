import { dateBound } from './query-dates.js';

describe('dateBound', () => {
  it('reads calendar dates as whole IST days', () => {
    expect(dateBound('start').parse('2026-12-24').toISOString()).toBe('2026-12-23T18:30:00.000Z');
    expect(dateBound('end').parse('2026-12-24').toISOString()).toBe('2026-12-24T18:29:59.999Z');
  });

  it('passes ISO date-times through and rejects junk', () => {
    expect(dateBound('start').parse('2026-12-24T10:00:00Z').toISOString()).toBe('2026-12-24T10:00:00.000Z');
    expect(dateBound('end').safeParse('yesterday').success).toBe(false);
    expect(dateBound('end').safeParse('2026-13-40').success).toBe(false);
    expect(dateBound('end').safeParse('2026-02-30').success).toBe(false);
    expect(dateBound('start').parse('2000-01-01').toISOString()).toBe('1999-12-31T18:30:00.000Z');
  });
});
