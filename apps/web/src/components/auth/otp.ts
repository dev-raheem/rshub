/** Pure helpers for the 6-box OTP input and Indian mobile display. */
export const OTP_LENGTH = 6;

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

export function emptyOtp(length = OTP_LENGTH): string[] {
  return Array.from({ length }, () => '');
}

/**
 * Apply typed or pasted text at a box index. A single digit fills that box; several digits
 * (paste / SMS autofill) spill into the following boxes. Returns the next box to focus.
 */
export function applyOtpInput(current: readonly string[], index: number, raw: string): { digits: string[]; focus: number } {
  const digits = [...current];
  const incoming = digitsOnly(raw);
  if (!incoming) {
    digits[index] = '';
    return { digits, focus: index };
  }
  // A full-length paste always replaces the whole code, regardless of which box had focus.
  const start = incoming.length >= digits.length ? 0 : index;
  let i = start;
  for (const ch of incoming) {
    if (i >= digits.length) break;
    digits[i] = ch;
    i++;
  }
  return { digits, focus: Math.min(i, digits.length - 1) };
}

/** Backspace behaviour: clear the current box, or step back and clear the previous one. */
export function applyOtpBackspace(current: readonly string[], index: number): { digits: string[]; focus: number } {
  const digits = [...current];
  if (digits[index]) {
    digits[index] = '';
    return { digits, focus: index };
  }
  const prev = Math.max(0, index - 1);
  digits[prev] = '';
  return { digits, focus: prev };
}

export function otpComplete(digits: readonly string[]): boolean {
  return digits.length > 0 && digits.every((d) => /^\d$/.test(d));
}

/** '+919876543210' | '919876543210' | '09876543210' → '9876543210' (anything else: digits as typed). */
export function tenDigitPhone(input: string | null | undefined): string {
  if (!input) return '';
  const d = digitsOnly(input);
  if (d.length === 12 && d.startsWith('91')) return d.slice(2);
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  return d.slice(0, 10);
}

/** '+919876543210' → '+91 98765 43210' */
export function displayPhone(input: string | null | undefined): string {
  const ten = tenDigitPhone(input);
  if (ten.length !== 10) return input ?? '';
  return `+91 ${ten.slice(0, 5)} ${ten.slice(5)}`;
}
