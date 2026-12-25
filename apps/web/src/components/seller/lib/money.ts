/**
 * Exact money/percentage conversions for seller inputs. Everything goes through string math so a
 * typed "1499.99" becomes exactly 149999 paise (never 149998.99999 from float multiplication).
 */

const MAX_WHOLE_DIGITS = 11; // ₹99,999,999,999 — far above zPaise's max, but still a safe integer in paise

/** Parse a rupee amount ("1,499.50", "₹ 999", ".5") into integer paise. Returns null when invalid. */
export function parseRupeesToPaise(input: string | null | undefined): number | null {
  if (input == null) return null;
  const s = String(input)
    .trim()
    .replace(/^(?:₹|rs\.?|inr)\s*/i, '')
    .replace(/[,\s]/g, '');
  if (s === '') return null;
  const m = /^(\d*)(?:\.(\d{0,2}))?$/.exec(s);
  if (!m) return null;
  const whole = m[1] ?? '';
  const frac = m[2] ?? '';
  if (whole === '' && frac === '') return null;
  if (whole.length > MAX_WHOLE_DIGITS) return null;
  const rupees = whole === '' ? 0 : Number.parseInt(whole, 10);
  const paise = Number.parseInt((frac + '00').slice(0, 2), 10);
  const total = rupees * 100 + paise;
  return Number.isSafeInteger(total) ? total : null;
}

/** Integer paise → editable rupee string: 149900 → "1499", 149950 → "1499.50". */
export function paiseToRupeeInput(paise: number | null | undefined): string {
  if (paise == null || !Number.isFinite(paise)) return '';
  const p = Math.trunc(paise);
  const sign = p < 0 ? '-' : '';
  const abs = Math.abs(p);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return frac === 0 ? `${sign}${whole}` : `${sign}${whole}.${String(frac).padStart(2, '0')}`;
}

/** Percentage string ("12.5", "10%") → basis points (1250). Up to two decimals. Null when invalid. */
export function parsePercentToBps(input: string | null | undefined): number | null {
  if (input == null) return null;
  const s = String(input).trim().replace(/%$/, '').trim();
  const m = /^(\d{1,3})(?:\.(\d{0,2}))?$/.exec(s);
  if (!m) return null;
  return Number.parseInt(m[1]!, 10) * 100 + Number.parseInt(((m[2] ?? '') + '00').slice(0, 2), 10);
}

/** Basis points → editable percent string: 1250 → "12.5", 1800 → "18". */
export function bpsToPercentInput(bps: number | null | undefined): string {
  if (bps == null || !Number.isFinite(bps)) return '';
  const b = Math.trunc(bps);
  const whole = Math.floor(b / 100);
  const frac = b % 100;
  if (frac === 0) return String(whole);
  return `${whole}.${String(frac).padStart(2, '0').replace(/0$/, '')}`;
}

/** Display basis points as a percentage label: 1800 → "18%", 1250 → "12.5%", 5 → "0.05%". */
export function formatBps(bps: number | null | undefined): string {
  if (bps == null || !Number.isFinite(bps)) return '—';
  return `${bpsToPercentInput(bps)}%`;
}

/** Parse a whole, non-negative integer ("1,200" → 1200). Null when invalid. */
export function parseWholeNumber(input: string | null | undefined, max = Number.MAX_SAFE_INTEGER): number | null {
  if (input == null) return null;
  const s = String(input).trim().replace(/[,\s]/g, '');
  if (!/^\d+$/.test(s) || s.length > 15) return null;
  const n = Number.parseInt(s, 10);
  return n <= max ? n : null;
}

/** Parse a signed integer ("-5", "+12") for stock deltas. */
export function parseSignedInteger(input: string | null | undefined): number | null {
  if (input == null) return null;
  const s = String(input).trim().replace(/[,\s]/g, '');
  if (!/^[+-]?\d+$/.test(s) || s.length > 16) return null;
  const n = Number.parseInt(s, 10);
  return Number.isSafeInteger(n) ? n : null;
}

/** Floored whole discount % for a preview (mirrors shared discountPercent). */
export function previewDiscount(pricePaise: number | null, mrpPaise: number | null): number {
  if (pricePaise == null || mrpPaise == null || mrpPaise <= 0 || pricePaise >= mrpPaise) return 0;
  return Math.floor(((mrpPaise - pricePaise) * 100) / mrpPaise);
}
