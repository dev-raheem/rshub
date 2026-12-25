/** Pure display helpers for the storefront (unit-tested). */

export interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  done: boolean;
}

export function timeLeft(endsAt: string | Date, now: number = Date.now()): TimeLeft {
  const end = typeof endsAt === 'string' ? Date.parse(endsAt) : endsAt.getTime();
  const ms = Number.isFinite(end) ? end - now : 0;
  if (ms <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, done: true };
  const s = Math.floor(ms / 1000);
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60, done: false };
}

export const pad2 = (n: number) => String(n).padStart(2, '0');

/** Percent share of each star level for review summary bars (rounded, safe for zero). */
export function ratingShares(breakdown: Record<'1' | '2' | '3' | '4' | '5', number>): { star: number; count: number; percent: number }[] {
  const total = (['1', '2', '3', '4', '5'] as const).reduce((s, k) => s + (breakdown[k] ?? 0), 0);
  return [5, 4, 3, 2, 1].map((star) => {
    const count = breakdown[String(star) as '1'] ?? 0;
    return { star, count, percent: total ? Math.round((count / total) * 100) : 0 };
  });
}

/** Split assistant text into paragraphs/lines for safe plain-text rendering (no HTML). */
export function textBlocks(text: string): string[][] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.split('\n').map((l) => l.trimEnd()))
    .filter((p) => p.some((l) => l.trim()));
}

/** Internal links only (CMS banner/section links may be absolute to our own site or relative). */
export function safeInternalHref(url: string | null | undefined, siteOrigin?: string): string | null {
  if (!url) return null;
  const u = url.trim();
  if (u.startsWith('/') && !u.startsWith('//') && !u.startsWith('/\\')) return u;
  if (siteOrigin && u.startsWith(siteOrigin)) return u.slice(siteOrigin.length) || '/';
  if (/^https:\/\//i.test(u)) return u;
  return null;
}

export function isExternalHref(href: string): boolean {
  return /^https?:\/\//i.test(href);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')).toUpperCase() || 'R';
}

export function firstName(name: string | null | undefined): string {
  return name?.trim().split(/\s+/)[0] || 'there';
}

/** "Since Mar 2025" style join date. */
export function sinceLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

/** Accept either a bare card array or a `{ items }` envelope (recommendation lists). */
export function asList<T>(x: unknown): T[] {
  if (Array.isArray(x)) return x as T[];
  if (x && typeof x === 'object' && Array.isArray((x as { items?: unknown }).items)) return (x as { items: T[] }).items;
  return [];
}
