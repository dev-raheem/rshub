/** IST calendar helpers for seller reports (India has no DST: fixed +05:30). */

const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;

/** 'YYYY-MM-DD' of the IST calendar day containing `d`. */
export function istDay(d: Date = new Date()): string {
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Shift a 'YYYY-MM-DD' day by `n` days. */
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Inclusive number of days between two 'YYYY-MM-DD' days. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
}

export function isValidDay(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00.000Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
}

export interface DayRange {
  from: string;
  to: string;
}

/** The last `days` IST days ending today (inclusive). */
export function lastNDays(days: number, now: Date = new Date()): DayRange {
  const to = istDay(now);
  return { from: addDays(to, -(days - 1)), to };
}

/** Start of the current IST month through today. */
export function monthToDate(now: Date = new Date()): DayRange {
  const to = istDay(now);
  return { from: `${to.slice(0, 8)}01`, to };
}

/** Short chart label for a 'YYYY-MM-DD' day: "24 Dec". */
export function shortDayLabel(day: string): string {
  const t = Date.parse(`${day.slice(0, 10)}T00:00:00.000Z`);
  if (!Number.isFinite(t)) return day;
  return new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** Hours elapsed since an ISO instant (negative when in the future). */
export function hoursSince(iso: string | null | undefined, now: Date = new Date()): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return (now.getTime() - t) / 3_600_000;
}

/** "in 5h 20m" / "3h 10m ago" relative to now, for SLA countdowns. */
export function relativeDuration(iso: string, now: Date = new Date()): string {
  const diff = Date.parse(iso) - now.getTime();
  const abs = Math.abs(diff);
  const h = Math.floor(abs / 3_600_000);
  const m = Math.floor((abs % 3_600_000) / 60_000);
  const label = h > 0 ? `${h}h ${m}m` : `${m}m`;
  return diff >= 0 ? `in ${label}` : `${label} ago`;
}

/** ISO instant → value for <input type="datetime-local"> in the browser's local time. */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** <input type="datetime-local"> value → ISO instant (null when empty/invalid). */
export function localInputToIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
