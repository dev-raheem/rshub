#!/usr/bin/env node
/**
 * Visual QA for many routes in ONE signed-in browser session (avoids auth rate limits).
 *   node scripts/screenshot-many.mjs <baseUrl> <outDir> <email:password|-> <route> [route…]
 */
import { chromium } from '@playwright/test';

const [base, outDir, login, ...routes] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
let problems = [];
page.on('console', (m) => m.type() === 'error' && !m.text().includes('instant navigation') && problems.push(m.text().slice(0, 160)));
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message.slice(0, 160)}`));
if (login && login !== '-') {
  const i = login.indexOf(':');
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  const st = await page.evaluate(async (c) => (await fetch('/api/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(c) })).status, { identifier: login.slice(0, i), password: login.slice(i + 1) });
  console.log(`login: ${st}`);
}
for (const r of routes) {
  problems = [];
  const res = await page.goto(`${base}${r}`, { waitUntil: 'networkidle', timeout: 90_000 }).catch((e) => (problems.push(e.message), null));
  await page.waitForTimeout(1500);
  const name = r.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'root';
  await page.screenshot({ path: `${outDir}/${name}.png` });
  const heading = await page.locator('h1').first().textContent({ timeout: 2000 }).catch(() => null);
  console.log(`${r}: ${res?.status() ?? 'ERR'} | h1="${heading ?? ''}" | ${problems.length ? problems.join(' || ') : 'ok'}`);
}
await browser.close();
