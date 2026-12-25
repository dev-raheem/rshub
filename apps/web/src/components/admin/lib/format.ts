/**
 * Pure formatting / conversion helpers for the admin panel. No React, no `@/` imports, so they are
 * unit tested directly with Vitest. Money is always integer paise; rates are integer basis points.
 */

const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;

// ── rates ────────────────────────────────────────────────────────────────────

/** 1800 → 18, 125 → 1.25 */
export function bpsToPercent(bps: number): number {
  return Math.round(bps) / 100;
}

/** "18" → 1800, "1.25" → 125, "" / invalid → null. Rounds to the nearest basis point. */
export function percentToBps(input: string | number): number | null {
  const s = typeof input === 'number' ? String(input) : input.trim().replace(/%$/, '').trim();
  if (s === '' || !/^-?\d*(\.\d*)?$/.test(s) || s === '.' || s === '-') return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

/** 1800 → "18%", 125 → "1.25%", 50 → "0.5%" */
export function formatBps(bps: number | null | undefined): string {
  if (bps == null) return '—';
  const pct = bpsToPercent(bps);
  return `${Number.isInteger(pct) ? pct : pct.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}%`;
}

// ── money ────────────────────────────────────────────────────────────────────

/**
 * Parse a rupee amount typed by an admin ("1,499.50", "₹ 200", "99") into integer paise.
 * Returns null for empty or invalid input and for more than two decimals.
 */
export function rupeesInputToPaise(input: string): number | null {
  const s = input.replace(/[₹,\s]/g, '');
  if (s === '' || !/^\d+(\.\d{0,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  const paise = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
  return Number.isSafeInteger(paise) ? paise : null;
}

/** 149950 → "1499.50", 20000 → "200" (for editable inputs, no grouping/symbol). */
export function paiseToRupeesInput(paise: number | null | undefined): string {
  if (paise == null || !Number.isFinite(paise)) return '';
  const whole = Math.trunc(paise / 100);
  const frac = Math.abs(paise % 100);
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, '0')}`;
}

/** Compact INR for chart axes: 0 → "₹0", 150000 (₹1,500) → "₹1.5K", ₹1.2 lakh → "₹1.2L", ₹3.4 crore → "₹3.4Cr". */
export function formatCompactINR(paise: number): string {
  const r = paise / 100;
  const abs = Math.abs(r);
  const sign = r < 0 ? '-' : '';
  const trim = (n: number) => (n >= 100 ? Math.round(n).toString() : n.toFixed(1).replace(/\.0$/, ''));
  if (abs >= 1e7) return `${sign}₹${trim(abs / 1e7)}Cr`;
  if (abs >= 1e5) return `${sign}₹${trim(abs / 1e5)}L`;
  if (abs >= 1e3) return `${sign}₹${trim(abs / 1e3)}K`;
  return `${sign}₹${Math.round(abs)}`;
}

const intFmt = new Intl.NumberFormat('en-IN');
export function formatNumber(n: number | null | undefined): string {
  return n == null ? '—' : intFmt.format(n);
}

/** Relative change between two values as a fraction (0.12 = +12%). null when the base is 0. */
export function deltaRatio(current: number, previous: number): number | null {
  if (!previous) return current ? null : 0;
  return (current - previous) / Math.abs(previous);
}

export function formatDelta(ratio: number | null): string {
  if (ratio == null) return 'new';
  const pct = ratio * 100;
  const rounded = Math.abs(pct) >= 10 ? Math.round(pct) : Math.round(pct * 10) / 10;
  return `${rounded > 0 ? '+' : ''}${rounded}%`;
}

// ── text ─────────────────────────────────────────────────────────────────────

/** "PENDING_REVIEW" → "Pending review", "IN_PAYOUT" → "In payout" */
export function humanize(value: string | null | undefined): string {
  if (!value) return '';
  const s = value.replace(/[_.-]+/g, ' ').trim().toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')).toUpperCase() || '?';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ── dates (IST) ──────────────────────────────────────────────────────────────

/** IST calendar date (YYYY-MM-DD) of an instant. */
export function istDate(at: Date): string {
  return new Date(at.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Inclusive day count between two YYYY-MM-DD dates. */
export function dayCount(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / DAY_MS) + 1;
}

export type RangePreset = '7d' | '30d' | '90d' | '12m';
export const RANGE_PRESETS: { value: RangePreset; label: string }[] = [
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: '90d', label: '90 days' },
  { value: '12m', label: '12 months' },
];

export interface DateRange {
  from: string;
  to: string;
}

/**
 * Inclusive IST date range for a preset ending today, plus the equally long range just before it
 * (for "vs previous period" deltas). 12m starts on the first of the month 11 months back.
 */
export function presetRange(preset: RangePreset, today: string): { current: DateRange; previous: DateRange; granularity: 'day' | 'month' } {
  if (preset === '12m') {
    const [y, m] = today.split('-').map(Number) as [number, number];
    const start = new Date(Date.UTC(y, m - 1 - 11, 1)).toISOString().slice(0, 10);
    const prevStart = new Date(Date.UTC(y, m - 1 - 23, 1)).toISOString().slice(0, 10);
    return { current: { from: start, to: today }, previous: { from: prevStart, to: addDays(start, -1) }, granularity: 'month' };
  }
  const days = preset === '7d' ? 7 : preset === '30d' ? 30 : 90;
  const from = addDays(today, -(days - 1));
  return {
    current: { from, to: today },
    previous: { from: addDays(from, -days), to: addDays(from, -1) },
    granularity: 'day',
  };
}

/** "2026-12-24" → "24 Dec"; month buckets ("2026-12-01", month) → "Dec 26". */
export function formatBucketLabel(date: string, granularity: 'day' | 'month'): string {
  const d = new Date(`${date}T00:00:00Z`);
  if (granularity === 'month') return d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** "5m ago" style relative time. `now` is injected for purity. */
export function relativeTime(iso: string, now: number): string {
  const diff = now - new Date(iso).getTime();
  const abs = Math.abs(diff);
  const future = diff < 0;
  const fmt = (n: number, unit: string) => (future ? `in ${n}${unit}` : `${n}${unit} ago`);
  if (abs < 45_000) return future ? 'in a moment' : 'just now';
  if (abs < 3_600_000) return fmt(Math.round(abs / 60_000), 'm');
  if (abs < DAY_MS) return fmt(Math.round(abs / 3_600_000), 'h');
  if (abs < 30 * DAY_MS) return fmt(Math.round(abs / DAY_MS), 'd');
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

/** Remaining time as "mm:ss" (or "h:mm:ss"); "0:00" once expired. */
export function formatCountdown(msRemaining: number): string {
  const total = Math.max(0, Math.floor(msRemaining / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** ISO instant → value for <input type="datetime-local"> in IST ("2026-12-24T18:30"). */
export function isoToIstInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  return new Date(t + IST_OFFSET_MS).toISOString().slice(0, 16);
}

/** <input type="datetime-local"> value interpreted as IST → ISO instant (null when empty/invalid). */
export function istInputToIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  return new Date(Date.UTC(y, mo - 1, d, h, mi) - IST_OFFSET_MS).toISOString();
}

/** Safe filename fragment for downloads. */
export function fileSafe(s: string): string {
  return s.replace(/[^a-z0-9._-]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'download';
}
