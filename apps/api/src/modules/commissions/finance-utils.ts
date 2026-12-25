import { z } from 'zod';

/**
 * Pure helpers shared by the sellers, commissions and payouts modules (sellers-finance workstream):
 * IST calendar-day handling, date-range query parsing, CSV building and rupee formatting.
 * India has no DST, so IST is a fixed +05:30 offset.
 */

export const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 'YYYY-MM-DD' of the IST calendar day containing `d`. */
export function istDateString(d: Date): string {
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC instant of 00:00 IST on the given IST calendar day ('YYYY-MM-DD'). */
export function istDayStart(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) - IST_OFFSET_MS);
}

/** UTC instant of 00:00 IST on the IST day containing `d`. */
export function startOfIstDay(d: Date): Date {
  return istDayStart(istDateString(d));
}

/** Shift an IST calendar day by `n` days. */
export function addIstDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Every IST day from `from` to `to` inclusive. */
export function istDaysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addIstDays(d, 1)) out.push(d);
  return out;
}

function isRealDate(v: string): boolean {
  if (!DATE_RE.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00.000Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
}

/** An IST calendar date in `YYYY-MM-DD` form. */
export const zIstDate = z.string().trim().refine(isRealDate, 'Use a valid date in YYYY-MM-DD format');

/** `?from=YYYY-MM-DD&to=YYYY-MM-DD` (IST, inclusive). Both optional. */
export const dateRangeQuerySchema = z
  .object({ from: zIstDate.optional(), to: zIstDate.optional() })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: '`from` must be on or before `to`', path: ['from'] });

export interface IstRange {
  /** IST calendar day (inclusive) */
  from: string;
  /** IST calendar day (inclusive) */
  to: string;
  /** UTC instant of 00:00 IST on `from` */
  start: Date;
  /** UTC instant of 00:00 IST on the day after `to` (exclusive upper bound) */
  endExclusive: Date;
}

export class RangeTooLargeError extends Error {
  constructor(readonly maxDays: number) {
    super(`Choose a date range of at most ${maxDays} days.`);
  }
}

/**
 * Resolve an optional from/to pair to a concrete IST range.
 * Defaults: `to` = today (IST); `from` = `to` − (defaultDays − 1), i.e. the last `defaultDays` days.
 */
export function resolveIstRange(
  q: { from?: string; to?: string },
  opts: { defaultDays?: number; maxDays?: number; now?: Date } = {},
): IstRange {
  const defaultDays = opts.defaultDays ?? 30;
  const to = q.to ?? (q.from ? maxDay(q.from, istDateString(opts.now ?? new Date())) : istDateString(opts.now ?? new Date()));
  const from = q.from ?? addIstDays(to, -(defaultDays - 1));
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
  if (opts.maxDays && days > opts.maxDays) throw new RangeTooLargeError(opts.maxDays);
  return { from, to, start: istDayStart(from), endExclusive: istDayStart(addIstDays(to, 1)) };
}

function maxDay(a: string, b: string): string {
  return a > b ? a : b;
}

/** Optional range: only constrains when at least one bound is supplied. */
export function optionalIstRange(q: { from?: string; to?: string }): { gte?: Date; lt?: Date } | undefined {
  if (!q.from && !q.to) return undefined;
  return {
    ...(q.from ? { gte: istDayStart(q.from) } : {}),
    ...(q.to ? { lt: istDayStart(addIstDays(q.to, 1)) } : {}),
  };
}

/** Integer paise → rupee string with exactly two decimals, e.g. 123456 → "1234.56", -5 → "-0.05". */
export function paiseToRupeeString(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(paise));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export type CsvCell = string | number | boolean | Date | null | undefined;

const NUMERIC = /^-?\d+(\.\d+)?$/;

/**
 * One CSV field (RFC 4180). Text starting with = + - @ (or tab/CR) is prefixed with an apostrophe
 * to neutralise spreadsheet formula injection; plain numbers are left untouched.
 */
export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return '';
  let s = value instanceof Date ? value.toISOString() : String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s) && !NUMERIC.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV document with a UTF-8 BOM (so Excel renders ₹ and Indian names correctly) and CRLF line endings. */
export function toCsv(header: string[], rows: CsvCell[][]): string {
  return '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Ratio in basis points (integer), 0 when the base is 0. */
export function ratioBps(part: number, base: number): number {
  return base > 0 ? Math.round((part * 10_000) / base) : 0;
}
