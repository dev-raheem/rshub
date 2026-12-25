import { formatINR } from '@rshub/shared';

/** Pure helpers shared by the AI tools (formatting, IST periods, text limits). */

const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;

export type SalesPeriod = 'today' | '7d' | '30d' | 'month';

/** UTC instant of midnight IST for the IST calendar day containing `d`. */
export function istDayStart(d: Date): Date {
  const shifted = d.getTime() + IST_OFFSET_MS;
  return new Date(Math.floor(shifted / DAY_MS) * DAY_MS - IST_OFFSET_MS);
}

/** UTC instant of midnight IST on the 1st of the IST month containing `d`. */
export function istMonthStart(d: Date): Date {
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - IST_OFFSET_MS);
}

/** IST calendar date "YYYY-MM-DD" (used for daily counters). */
export function istDateKey(d: Date = new Date()): string {
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** [from, to) range for a reporting period, evaluated in IST. */
export function periodRange(period: SalesPeriod, now: Date = new Date()): { from: Date; to: Date; label: string } {
  const today = istDayStart(now);
  switch (period) {
    case 'today':
      return { from: today, to: now, label: `Today (${formatIstDate(today)})` };
    case '7d':
      return { from: new Date(today.getTime() - 6 * DAY_MS), to: now, label: 'Last 7 days (including today)' };
    case '30d':
      return { from: new Date(today.getTime() - 29 * DAY_MS), to: now, label: 'Last 30 days (including today)' };
    case 'month': {
      const from = istMonthStart(now);
      const monthName = new Date(from.getTime() + IST_OFFSET_MS).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
      return { from, to: now, label: `${monthName} (month to date)` };
    }
  }
}

export function formatIstDate(d: Date | null | undefined): string | null {
  if (!d) return null;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

export function formatIstDateTime(d: Date | null | undefined): string | null {
  if (!d) return null;
  return d.toLocaleString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
  });
}

/** Paise → "₹14,999" (shared Indian-grouped formatter). */
export function rupees(paise: number): string {
  return formatINR(Math.round(paise));
}

/** Money as both machine and human readable values for tool output. */
export function money(paise: number): { paise: number; formatted: string } {
  return { paise, formatted: rupees(paise) };
}

/** Truncate to `max` characters at a word boundary, appending an ellipsis when cut. */
export function truncateText(input: string | null | undefined, max: number): string {
  const s = (input ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, Math.max(1, max - 1));
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:–-]+$/, '')}…`;
}

/** Truncate to at most `max` characters at a word boundary WITHOUT adding an ellipsis (SEO fields). */
export function clampWords(input: string, max: number): string {
  const s = input.replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max + 1);
  const lastSpace = cut.lastIndexOf(' ');
  const out = lastSpace > max * 0.5 ? cut.slice(0, lastSpace) : s.slice(0, max);
  return out.replace(/[\s,;:|–-]+$/, '').slice(0, max);
}

/** Conversation title from the first user message. */
export function conversationTitle(message: string): string {
  return truncateText(message, 80) || 'New conversation';
}

/** Lower-case, punctuation-light form used to detect product mentions in a reply. */
export function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[™®©"“”‘’']/g, '')
    .replace(/[^a-z0-9₹]+/g, ' ')
    .trim();
}

/** "Redmi Note 13 5G (Arctic White, 8GB)" → "Redmi Note 13 5G" */
export function coreTitle(title: string): string {
  return title.split(/\s[|–-]\s|[(,[]/)[0]!.trim();
}

/**
 * Selection of products the reply actually talks about: a product is referenced when its full
 * title, core title or slug (≥ 6 chars, normalised) appears in the reply. Results are sorted by
 * where they are first mentioned.
 */
export function referencedProducts<T extends { slug: string; title: string }>(reply: string, products: T[]): T[] {
  const text = ` ${normalizeForMatch(reply)} `;
  const hits: { p: T; at: number }[] = [];
  for (const p of products) {
    const candidates = [normalizeForMatch(p.title), normalizeForMatch(coreTitle(p.title)), normalizeForMatch(p.slug)].filter(
      (c) => c.length >= 6,
    );
    let at = -1;
    for (const c of candidates) {
      const i = text.indexOf(` ${c} `);
      if (i >= 0 && (at < 0 || i < at)) at = i;
    }
    if (at >= 0) hits.push({ p, at });
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.p);
}
