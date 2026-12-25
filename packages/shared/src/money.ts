/**
 * Money is always handled as integer paise (1 ₹ = 100 paise) to avoid floating point errors.
 */

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

const inrWhole = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const inrFraction = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Format paise as Indian Rupees with Indian digit grouping, e.g. 1499900 → "₹14,999".
 * Fractional paise amounts render with 2 decimals ("₹149.50").
 */
export function formatINR(paise: number, opts: { forceDecimals?: boolean } = {}): string {
  const rupees = paise / 100;
  if (opts.forceDecimals || paise % 100 !== 0) return inrFraction.format(rupees);
  return inrWhole.format(rupees);
}

/** Whole-number discount percentage of price vs MRP (floored, never negative). */
export function discountPercent(mrpPaise: number, pricePaise: number): number {
  if (mrpPaise <= 0 || pricePaise >= mrpPaise) return 0;
  return Math.floor(((mrpPaise - pricePaise) / mrpPaise) * 100);
}

/** Basis points helper: 1800 bps = 18%. Rounds half away from zero to the nearest paisa. */
export function applyBps(amountPaise: number, bps: number): number {
  return Math.round((amountPaise * bps) / 10_000);
}
