import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, istDay, isValidDay, lastNDays, monthToDate } from './dates';

describe('IST dates', () => {
  it('uses the IST calendar day', () => {
    expect(istDay(new Date('2026-12-24T19:00:00.000Z'))).toBe('2026-12-25');
    expect(istDay(new Date('2026-12-24T18:00:00.000Z'))).toBe('2026-12-24');
  });
  it('shifts and counts days', () => {
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(daysBetween('2026-12-01', '2026-12-31')).toBe(31);
  });
  it('validates days', () => {
    expect(isValidDay('2026-02-30')).toBe(false);
    expect(isValidDay('2026-02-28')).toBe(true);
  });
  it('builds ranges', () => {
    const now = new Date('2026-12-25T04:00:00.000Z');
    expect(lastNDays(7, now)).toEqual({ from: '2026-12-19', to: '2026-12-25' });
    expect(monthToDate(now)).toEqual({ from: '2026-12-01', to: '2026-12-25' });
  });
});
