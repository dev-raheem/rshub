/** Compact Indian-style rupee label for chart axes: 12345600 paise → "₹1.2L". */
export function compactINR(paise: number): string {
  const r = paise / 100;
  const abs = Math.abs(r);
  const fmt = (n: number, s: string) => `₹${(Math.round(n * 10) / 10).toString()}${s}`;
  if (abs >= 1e7) return fmt(r / 1e7, 'Cr');
  if (abs >= 1e5) return fmt(r / 1e5, 'L');
  if (abs >= 1e3) return fmt(r / 1e3, 'K');
  return `₹${Math.round(r)}`;
}

/** "12.5%" from basis points with one decimal. */
export function pctFromBps(bps: number): string {
  return `${(Math.round(bps / 10) / 10).toFixed(1)}%`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
}
