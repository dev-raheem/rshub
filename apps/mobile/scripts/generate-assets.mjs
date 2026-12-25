// Generates app icon / adaptive icon / splash / notification PNGs from the RSHUB brand mark.
// Usage: node scripts/generate-assets.mjs  (uses sharp from apps/api/node_modules)
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const require = createRequire(path.resolve(root, '../api/package.json'));
const sharp = require('sharp');
const out = (f) => path.join(root, 'assets/images', f);

const bag = (stroke = '#fff', fill = '#fff', accent = true) => `
  <path d="M19 18.5v-2.6a5 5 0 0 1 10 0v2.6" fill="none" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M12.8 18.5h22.4l-1.7 17.3a3 3 0 0 1-3 2.7H17.5a3 3 0 0 1-3-2.7z" fill="${fill}"/>
  ${accent ? `<g stroke="#FF7A1A" stroke-width="1.8" stroke-linecap="round"><path d="M24 27.6 18.6 31.6M24 27.6l5.4 4M24 27.6v-5.2"/></g>
  <circle cx="24" cy="27.6" r="3.4" fill="#FF7A1A"/>
  <circle cx="18.4" cy="31.8" r="1.7" fill="#1E4DD8"/><circle cx="29.6" cy="31.8" r="1.7" fill="#1E4DD8"/><circle cx="24" cy="22.2" r="1.7" fill="#1E4DD8"/>` : ''}`;
const grad = `<defs><linearGradient id="g" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#3563E6"/><stop offset="1" stop-color="#1538A8"/></linearGradient></defs>`;

// full-bleed square icon (stores apply their own mask)
const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${grad}<rect width="48" height="48" fill="url(#g)"/><g transform="translate(24 27) scale(1.08) translate(-24 -27)">${bag()}</g></svg>`;
// rounded mark (splash / favicon)
const markSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${grad}<rect width="48" height="48" rx="13" fill="url(#g)"/>${bag()}</svg>`;
// adaptive foreground: bag only, inside the 66% safe zone
const fgSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><g transform="translate(24 26.5) scale(0.78) translate(-24 -27)">${bag()}</g></svg>`;
const bgSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${grad}<rect width="48" height="48" fill="url(#g)"/></svg>`;
const monoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><g transform="translate(24 26.5) scale(0.78) translate(-24 -27)">${bag('#fff', '#fff', false)}</g></svg>`;
const notifSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><g transform="translate(24 27) scale(1.35) translate(-24 -27)">${bag('#fff', '#fff', false)}</g></svg>`;

const jobs = [
  [iconSvg, 1024, 'icon.png'],
  [markSvg, 1024, 'splash-icon.png'],
  [fgSvg, 1024, 'android-icon-foreground.png'],
  [bgSvg, 1024, 'android-icon-background.png'],
  [monoSvg, 1024, 'android-icon-monochrome.png'],
  [notifSvg, 96, 'notification-icon.png'],
  [markSvg, 48, 'favicon.png'],
  [markSvg, 256, 'logo-mark.png'],
];
for (const [svg, size, file] of jobs) {
  await sharp(Buffer.from(svg), { density: 1200 }).resize(size, size).png().toFile(out(file));
  console.log('wrote', file, size);
}
