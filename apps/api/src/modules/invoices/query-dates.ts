import { z } from 'zod';

const IST_OFFSET_MS = 330 * 60_000;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Date-range query bound. Accepts an ISO date-time ("2026-12-24T10:00:00Z") or a calendar date
 * ("2026-12-24"); a calendar date is read in IST and covers the whole day, so `from=2026-12-24&to=2026-12-24`
 * means "placed on 24 Dec (IST)".
 */
export function dateBound(edge: 'start' | 'end') {
  return z
    .string()
    .trim()
    .max(40)
    .transform((v, ctx) => {
      const m = DATE_ONLY.exec(v);
      let d: Date;
      if (m) {
        const [y, mo, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
        const midnightUtc = new Date(Date.UTC(y, mo - 1, day));
        const real = midnightUtc.getUTCFullYear() === y && midnightUtc.getUTCMonth() === mo - 1 && midnightUtc.getUTCDate() === day;
        const start = midnightUtc.getTime() - IST_OFFSET_MS;
        d = real ? new Date(edge === 'start' ? start : start + 86_400_000 - 1) : new Date(NaN);
      } else {
        d = new Date(v);
      }
      if (Number.isNaN(d.getTime())) {
        ctx.addIssue({ code: 'custom', message: 'Enter a valid date (YYYY-MM-DD) or ISO date-time' });
        return z.NEVER;
      }
      return d;
    });
}
