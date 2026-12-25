import { z } from 'zod';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { AdminErrorCode } from './admin-errors.js';

/**
 * India Standard Time helpers. IST is a fixed UTC+05:30 offset (no DST), so calendar-day maths can
 * be done with plain UTC arithmetic. Dates on the wire are IST calendar days formatted YYYY-MM-DD.
 */
export const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parts(date: string): [number, number, number] | null {
  const m = DATE_RE.exec(date);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return [y, mo, d];
}

export function isValidDate(date: string): boolean {
  const p = parts(date);
  return !!p && p[0] >= 2000 && p[0] <= 2100;
}

/** zod schema for an IST calendar date `YYYY-MM-DD`. */
export const zIstDate = z.string().trim().refine(isValidDate, 'Use a valid date in YYYY-MM-DD format');

/** The IST calendar date of an instant, e.g. 2026-03-10T19:00Z → "2026-03-11". */
export function istDate(at: Date = new Date()): string {
  return new Date(at.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const p = parts(date);
  if (!p) throw new Error(`Invalid date ${date}`);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2]) + days * DAY_MS).toISOString().slice(0, 10);
}

/** UTC instant of IST midnight at the start of `date`. */
export function istDayStartUtc(date: string): Date {
  const p = parts(date);
  if (!p) throw new Error(`Invalid date ${date}`);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2]) - IST_OFFSET_MS);
}

/** Whole days from `from` to `to` (inclusive count): same day → 1. */
export function dayCount(from: string, to: string): number {
  return Math.round((istDayStartUtc(to).getTime() - istDayStartUtc(from).getTime()) / DAY_MS) + 1;
}

/** Calendar months touched by the range (inclusive): Jan 31 → Feb 1 → 2. */
export function monthCount(from: string, to: string): number {
  const a = parts(from)!;
  const b = parts(to)!;
  return (b[0] - a[0]) * 12 + (b[1] - a[1]) + 1;
}

export interface DateRange {
  from: string;
  to: string;
}

export const DEFAULT_RANGE_DAYS = 30;

/**
 * Resolve an optional from/to pair (IST dates, inclusive). Missing values default to the last
 * `DEFAULT_RANGE_DAYS` IST days ending today. Throws 400 INVALID_DATE_RANGE when from > to or the
 * range exceeds `maxBuckets` (days or months depending on `granularity`).
 */
export function resolveRange(
  q: { from?: string; to?: string },
  opts: { granularity?: 'day' | 'month'; maxBuckets?: number; now?: Date } = {},
): DateRange {
  const today = istDate(opts.now);
  const to = q.to ?? (q.from ? maxDate(q.from, today) : today);
  const from = q.from ?? addDays(to, -(DEFAULT_RANGE_DAYS - 1));
  if (from > to) {
    throw AppException.badRequest('The start date must be on or before the end date.', AdminErrorCode.INVALID_DATE_RANGE);
  }
  if (opts.maxBuckets) {
    const buckets = opts.granularity === 'month' ? monthCount(from, to) : dayCount(from, to);
    if (buckets > opts.maxBuckets) {
      throw AppException.badRequest(
        `This range is too long. Choose at most ${opts.maxBuckets} ${opts.granularity === 'month' ? 'months' : 'days'}.`,
        AdminErrorCode.INVALID_DATE_RANGE,
      );
    }
  }
  return { from, to };
}

function maxDate(a: string, b: string): string {
  return a > b ? a : b;
}

/**
 * Parse a filter bound that may be an IST date (`YYYY-MM-DD`) or a full ISO-8601 timestamp.
 * Date-only values snap to IST day boundaries: `from` → start of that day; `to` → start of the next
 * day (use as an exclusive upper bound).
 */
export function parseBound(value: string, kind: 'from' | 'to'): Date {
  if (DATE_RE.test(value)) {
    if (!isValidDate(value)) throw AppException.badRequest(`Invalid date: ${value}`, ErrorCode.VALIDATION_FAILED);
    return istDayStartUtc(kind === 'from' ? value : addDays(value, 1));
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw AppException.badRequest(`Invalid date: ${value}`, ErrorCode.VALIDATION_FAILED);
  return d;
}

export const zDateOrDateTime = z
  .string()
  .trim()
  .max(40)
  .refine((v) => (DATE_RE.test(v) ? isValidDate(v) : !Number.isNaN(new Date(v).getTime()) && /^\d{4}-\d{2}-\d{2}T/.test(v)), 'Use YYYY-MM-DD or an ISO-8601 timestamp');
