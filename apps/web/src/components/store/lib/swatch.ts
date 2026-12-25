/** Best-effort CSS colour for a colour facet name ("Midnight Black" → black). Null when unknown. */
const NAMED: Record<string, string> = {
  black: '#111827', white: '#ffffff', grey: '#9ca3af', gray: '#9ca3af', silver: '#c0c4cc', red: '#dc2626', maroon: '#7f1d1d',
  pink: '#ec4899', rose: '#f43f5e', orange: '#f97316', yellow: '#facc15', mustard: '#d4a017', gold: '#d4af37', beige: '#e8dcc4',
  cream: '#f5f0e1', brown: '#7c4a1e', tan: '#c8a27a', khaki: '#bdb76b', olive: '#708238', green: '#16a34a', mint: '#98e2c6',
  teal: '#0d9488', turquoise: '#40e0d0', cyan: '#06b6d4', aqua: '#22d3ee', blue: '#2563eb', navy: '#1e2a5a', indigo: '#4f46e5',
  purple: '#7e22ce', violet: '#8b5cf6', lavender: '#c4b5fd', magenta: '#d946ef', peach: '#ffcba4', coral: '#ff7f50', copper: '#b87333',
  bronze: '#cd7f32', charcoal: '#36454f', graphite: '#41424c', ivory: '#fffff0', wine: '#722f37', burgundy: '#800020', sky: '#7dd3fc',
};

export function swatchColor(name: string): string | null {
  const words = name.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  for (let i = words.length - 1; i >= 0; i--) {
    const c = NAMED[words[i]!];
    if (c) return c;
  }
  return null;
}

export function isLightColor(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1]!, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 200;
}
