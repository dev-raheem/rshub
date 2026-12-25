import { hashString } from './rng.js';

/**
 * Pure SVG builders for generated seed artwork (brand wordmarks, store monograms, fictional book
 * covers, offline placeholders, demo KYC documents). They are rasterised with sharp and re-encoded
 * with processImage() before storage, so no SVG is ever served to clients.
 */

const FONT = "Helvetica Neue, Helvetica, Arial, 'Liberation Sans', sans-serif";
const SERIF = "Georgia, 'Times New Roman', 'Liberation Serif', serif";

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Up to two initials from a name ("Desi Harvest" → "DH", "Voltix" → "VO"). */
export function initials(name: string): string {
  const words = name.replace(/[^A-Za-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'RS';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[1]![0]!).toUpperCase();
}

const PALETTES: readonly [string, string][] = [
  ['#1E4DD8', '#0A1633'],
  ['#FF7A1A', '#E5600A'],
  ['#12A150', '#0B6B36'],
  ['#7C3AED', '#4C1D95'],
  ['#0EA5E9', '#075985'],
  ['#E5484D', '#9F1239'],
  ['#F5A524', '#B45309'],
  ['#14B8A6', '#0F766E'],
];

/** Stable gradient pair for a label. */
export function paletteFor(label: string): [string, string] {
  return PALETTES[hashString(label) % PALETTES.length]!;
}

/** Wrap text into lines of at most `max` characters (word boundaries). */
export function wrapText(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (!line) line = word;
    else if ((line + ' ' + word).length <= max) line += ' ' + word;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Brand wordmark: brand colour background, name in white, optional small tagline. */
export function wordmarkSvg(opts: { name: string; color: string; accent: string; tagline?: string; width?: number; height?: number }): string {
  const w = opts.width ?? 600;
  const h = opts.height ?? 300;
  const name = escapeXml(opts.name);
  const size = Math.min(92, Math.floor((w * 0.82) / Math.max(4, opts.name.length * 0.58)));
  const tagline = opts.tagline
    ? `<text x="50%" y="${h * 0.73}" text-anchor="middle" font-family="${FONT}" font-size="22" letter-spacing="4" fill="#FFFFFF" fill-opacity="0.85">${escapeXml(opts.tagline.toUpperCase())}</text>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${opts.color}"/><stop offset="1" stop-color="${opts.accent}"/></linearGradient></defs>
  <rect width="${w}" height="${h}" rx="28" fill="url(#g)"/>
  <rect x="${w * 0.08}" y="${h * 0.16}" width="10" height="${h * 0.68}" rx="5" fill="#FFFFFF" fill-opacity="0.35"/>
  <text x="50%" y="${opts.tagline ? h * 0.52 : h * 0.6}" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="${size}" fill="#FFFFFF">${name}</text>
  ${tagline}
</svg>`;
}

/** Square store logo: monogram in a circle over the store colour. */
export function monogramSvg(opts: { name: string; color: string; accent: string; size?: number }): string {
  const s = opts.size ?? 512;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${opts.color}"/><stop offset="1" stop-color="${opts.accent}"/></linearGradient></defs>
  <rect width="${s}" height="${s}" fill="url(#g)"/>
  <circle cx="${s / 2}" cy="${s / 2}" r="${s * 0.36}" fill="#FFFFFF" fill-opacity="0.14" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="${s * 0.015}"/>
  <text x="50%" y="${s * 0.6}" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="${s * 0.3}" fill="#FFFFFF">${escapeXml(initials(opts.name))}</text>
</svg>`;
}

/** Typographic cover for a fictional book. */
export function bookCoverSvg(opts: { title: string; subtitle?: string; author: string; publisher: string; color: string; accent: string }): string {
  const w = 1200;
  const h = 1200;
  // the cover itself is a 3:4 panel centred on a soft backdrop so it sits well in square galleries
  const cw = 760;
  const ch = 1013;
  const x0 = (w - cw) / 2;
  const y0 = (h - ch) / 2;
  const titleLines = wrapText(opts.title, 16).slice(0, 4);
  const subLines = opts.subtitle ? wrapText(opts.subtitle, 34).slice(0, 3) : [];
  const title = titleLines
    .map((l, i) => `<text x="${w / 2}" y="${y0 + 300 + i * 92}" text-anchor="middle" font-family="${SERIF}" font-weight="700" font-size="78" fill="#FFFFFF">${escapeXml(l)}</text>`)
    .join('');
  const subStart = y0 + 300 + titleLines.length * 92 + 30;
  const sub = subLines
    .map((l, i) => `<text x="${w / 2}" y="${subStart + i * 40}" text-anchor="middle" font-family="${FONT}" font-size="30" fill="#FFFFFF" fill-opacity="0.85">${escapeXml(l)}</text>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="#F3F4F6"/>
  <rect x="${x0 + 18}" y="${y0 + 22}" width="${cw}" height="${ch}" rx="10" fill="#000000" fill-opacity="0.18"/>
  <defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${opts.color}"/><stop offset="1" stop-color="${opts.accent}"/></linearGradient></defs>
  <rect x="${x0}" y="${y0}" width="${cw}" height="${ch}" rx="10" fill="url(#c)"/>
  <rect x="${x0}" y="${y0}" width="34" height="${ch}" fill="#000000" fill-opacity="0.18"/>
  <rect x="${x0 + 90}" y="${y0 + 170}" width="${cw - 180}" height="4" fill="#FFFFFF" fill-opacity="0.7"/>
  ${title}
  ${sub}
  <rect x="${x0 + 90}" y="${y0 + ch - 230}" width="${cw - 180}" height="4" fill="#FFFFFF" fill-opacity="0.7"/>
  <text x="${w / 2}" y="${y0 + ch - 160}" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="40" letter-spacing="3" fill="#FFFFFF">${escapeXml(opts.author.toUpperCase())}</text>
  <text x="${w / 2}" y="${y0 + ch - 90}" text-anchor="middle" font-family="${FONT}" font-size="26" letter-spacing="6" fill="#FFFFFF" fill-opacity="0.8">${escapeXml(opts.publisher.toUpperCase())}</text>
</svg>`;
}

/** Clearly-labelled placeholder used when a photo cannot be downloaded. */
export function placeholderSvg(opts: { label: string; width: number; height: number }): string {
  const { width: w, height: h } = opts;
  const [c1, c2] = paletteFor(opts.label);
  const lines = wrapText(opts.label, 28).slice(0, 2);
  const small = Math.max(18, Math.round(Math.min(w, h) * 0.035));
  const big = Math.round(Math.min(w, h) * 0.28);
  const label = lines
    .map((l, i) => `<text x="50%" y="${h * 0.7 + i * small * 1.4}" text-anchor="middle" font-family="${FONT}" font-size="${small}" fill="#FFFFFF" fill-opacity="0.92">${escapeXml(l)}</text>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
  <rect width="${w}" height="${h}" fill="url(#g)"/>
  <text x="50%" y="${h * 0.52}" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="${big}" fill="#FFFFFF" fill-opacity="0.9">${escapeXml(initials(opts.label))}</text>
  ${label}
  <text x="50%" y="${h - small * 1.6}" text-anchor="middle" font-family="${FONT}" font-size="${Math.round(small * 0.8)}" letter-spacing="3" fill="#FFFFFF" fill-opacity="0.75">DEMO PLACEHOLDER IMAGE</text>
</svg>`;
}

/** Stand-in for a KYC document scan. Never resembles a real government document. */
export function demoDocumentSvg(opts: { heading: string; lines: string[] }): string {
  const w = 1000;
  const h = 640;
  const body = opts.lines
    .map((l, i) => `<text x="60" y="${250 + i * 52}" font-family="${FONT}" font-size="30" fill="#1D2939">${escapeXml(l)}</text>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="#FFFFFF"/>
  <rect x="16" y="16" width="${w - 32}" height="${h - 32}" fill="none" stroke="#C3CAD9" stroke-width="4" stroke-dasharray="18 10"/>
  <text x="60" y="110" font-family="${FONT}" font-weight="700" font-size="44" fill="#0A1633">${escapeXml(opts.heading)}</text>
  <text x="60" y="165" font-family="${FONT}" font-size="26" fill="#E5484D">SAMPLE DOCUMENT FOR THE RSHUB DEMO - NOT A REAL RECORD</text>
  ${body}
</svg>`;
}
