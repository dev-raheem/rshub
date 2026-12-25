#!/usr/bin/env node
/**
 * Visual check helper (uses the locally installed Google Chrome — no browser download).
 *   node scripts/screenshot.mjs <url> <out.png> [--mobile] [--full] [--wait=<ms>] [--login=<email>:<password>]
 * --login signs in through the web app's own /api/v1/auth/login (cookie session) before visiting <url>.
 * Prints console errors and failed requests so broken pages are caught, then saves a screenshot.
 */
import { chromium } from '@playwright/test';

const [url, out, ...flags] = process.argv.slice(2);
if (!url || !out) {
  console.error('usage: node scripts/screenshot.mjs <url> <out.png> [--mobile] [--full] [--wait=ms]');
  process.exit(2);
}
const mobile = flags.includes('--mobile');
const full = flags.includes('--full');
const wait = Number(flags.find((f) => f.startsWith('--wait='))?.split('=')[1] ?? 800);

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext(
  mobile
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
);
const page = await context.newPage();
const problems = [];
const login = flags.find((f) => f.startsWith('--login='))?.slice('--login='.length);
if (login) {
  const i = login.indexOf(':');
  const creds = { identifier: login.slice(0, i), password: login.slice(i + 1) };
  await page.goto(new URL(url).origin, { waitUntil: 'domcontentloaded' });
  const status = await page.evaluate(async (c) => {
    const r = await fetch('/api/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(c) });
    return r.status;
  }, creds);
  if (status !== 200) problems.push(`login failed with HTTP ${status}`);
}
page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('requestfailed', (r) => {
  const err = r.failure()?.errorText ?? '';
  if (!err.includes('ERR_ABORTED')) problems.push(`requestfailed: ${r.url()} ${err}`);
});
const res = await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 }).catch((e) => {
  problems.push(`navigation: ${e.message}`);
  return null;
});
await page.waitForTimeout(wait);
await page.screenshot({ path: out, fullPage: full });
console.log(JSON.stringify({ url, status: res?.status() ?? null, title: await page.title(), screenshot: out, problems }, null, 2));
await browser.close();
