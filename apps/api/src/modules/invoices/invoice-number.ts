import { createHash } from 'node:crypto';

/** GST rule 46: an invoice number is at most 16 characters and unique per supplier per financial year. */
export const INVOICE_NUMBER_MAX_LENGTH = 16;
export const INVOICE_SEQ_MAX = 999_999;

/** "2026-27" → "2627". */
export function fyCode(financialYear: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(financialYear);
  if (!m) throw new Error(`Invalid financial year "${financialYear}"`);
  return `${m[1]!.slice(2)}${m[2]}`;
}

/** "<FY 4 digits>-<seller code 3-4 chars>-<6-digit sequence>", e.g. "2627-ACME-000042" (16 chars). */
export function formatInvoiceNumber(financialYear: string, sellerCode: string, sequence: number): string {
  if (!/^[A-Z0-9]{3,4}$/.test(sellerCode)) throw new Error(`Invalid seller code "${sellerCode}"`);
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > INVOICE_SEQ_MAX) {
    throw new Error(`Invoice sequence ${sequence} is out of range for financial year ${financialYear}`);
  }
  const value = `${fyCode(financialYear)}-${sellerCode}-${String(sequence).padStart(6, '0')}`;
  if (value.length > INVOICE_NUMBER_MAX_LENGTH) throw new Error(`Invoice number ${value} exceeds 16 characters`);
  return value;
}

export function parseInvoiceNumber(value: string): { fy: string; code: string; sequence: number } | null {
  const m = /^(\d{4})-([A-Z0-9]{3,4})-(\d{6})$/.exec(value);
  return m ? { fy: m[1]!, code: m[2]!, sequence: Number(m[3]) } : null;
}

const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * Ordered seller-code candidates. The first one not already used by another seller is assigned on the
 * seller's first invoice and then reused forever (it is read back from that invoice), so a seller's
 * code never changes. Readable codes come first (from the store slug), then hash-derived fallbacks.
 */
export function sellerCodeCandidates(seller: { id: string; slug: string }): string[] {
  const letters = seller.slug.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const out: string[] = [];
  if (letters.length >= 4) out.push(letters.slice(0, 4));
  if (letters.length >= 3) {
    const stem = letters.slice(0, 3);
    out.push(stem);
    for (const c of ALNUM) out.push(`${stem}${c}`);
  }
  for (let i = 0; out.length < 120; i++) {
    const h = createHash('sha256').update(`${seller.id}:${i}`).digest();
    let code = '';
    for (let j = 0; j < 4; j++) code += ALNUM[h[j]! % 36];
    out.push(code);
  }
  return [...new Set(out)].filter((c) => /^[A-Z0-9]{3,4}$/.test(c));
}
