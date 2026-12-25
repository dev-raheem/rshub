/**
 * Order numbers: "RS" + YYMMDD (IST calendar day) + per-day sequence (zero-padded to 5 digits,
 * grows beyond 99 999 if ever needed) + one Luhn check digit, e.g. RS261225000017.
 * The check digit lets support staff and the customer care bot catch mistyped order numbers.
 */

const IST_OFFSET_MS = 330 * 60_000;

/** IST calendar day key YYMMDD for `at`. */
export function istDayKey(at: Date = new Date()): string {
  const ist = new Date(at.getTime() + IST_OFFSET_MS);
  const yy = String(ist.getUTCFullYear() % 100).padStart(2, '0');
  const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

/** Luhn (mod 10) check digit for a string of digits. */
export function luhnCheckDigit(digits: string): string {
  if (!/^\d+$/.test(digits)) throw new Error('luhnCheckDigit expects digits only');
  let sum = 0;
  // walk from the right; the digit next to the (future) check digit is doubled
  for (let i = digits.length - 1, double = true; i >= 0; i--, double = !double) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return String((10 - (sum % 10)) % 10);
}

export function formatOrderNumber(dayKey: string, sequence: number): string {
  if (!/^\d{6}$/.test(dayKey)) throw new Error('dayKey must be YYMMDD');
  if (!Number.isInteger(sequence) || sequence < 1) throw new Error('sequence must be a positive integer');
  const body = `${dayKey}${String(sequence).padStart(5, '0')}`;
  return `RS${body}${luhnCheckDigit(body)}`;
}

/** True when `value` looks like an RSHUB order number with a valid check digit. */
export function isValidOrderNumber(value: string): boolean {
  const m = /^RS(\d{11,})$/.exec(value.trim().toUpperCase());
  if (!m) return false;
  const digits = m[1]!;
  return luhnCheckDigit(digits.slice(0, -1)) === digits.slice(-1);
}
