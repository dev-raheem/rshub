#!/usr/bin/env node
/**
 * Smoke-crawl routes with the local Chrome: status, console errors, failed requests, and whether the
 * page shows an error boundary. Optional login per group. Usage: node scripts/crawl.mjs <base> <routes.json> [outDir]
 * routes.json: [{ "login": "email:password" | null, "routes": ["/", "/cart", ...] }]
 */
import { readFileSync, mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [base, file, outDir] = process.argv.slice(2);
const groups = JSON.parse(readFileSync(file, 'utf8'));
if (outDir) mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const report = [];
for (const g of groups) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  const page = await context.newPage();
  if (g.login) {
    const i = g.login.indexOf(':');
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    const st = await page.evaluate(async (c) => (await fetch('/api/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(c) })).status, { identifier: g.login.slice(0, i), password: g.login.slice(i + 1) });
    if (st !== 200) report.push({ route: `LOGIN ${g.login.slice(0, i)}`, status: st, problems: ['login failed'] });
  }
  for (const route of g.routes) {
    const problems = [];
    const onConsole = (m) => {
      if (m.type() !== 'error') return;
      const t = m.text();
      if (/instant navigation|Download the React DevTools|\[Fast Refresh\]/i.test(t)) return;
      problems.push(`console: ${t.slice(0, 200)}`);
    };
    const onPageError = (e) => problems.push(`pageerror: ${e.message.slice(0, 200)}`);
    const onFailed = (r) => {
      const err = r.failure()?.errorText ?? '';
      if (!err.includes('ERR_ABORTED')) problems.push(`requestfailed: ${r.url().slice(0, 120)} ${err}`);
    };
    const onResponse = (r) => {
      const u = r.url();
      if (u.includes('/api/v1/') && r.status() >= 400 && r.status() !== 401) problems.push(`api ${r.status()}: ${r.request().method()} ${u.replace(base, '').slice(0, 120)}`);
    };
    page.on('console', onConsole); page.on('pageerror', onPageError); page.on('requestfailed', onFailed); page.on('response', onResponse);
    let status = null;
    try {
      const res = await page.goto(base + route, { waitUntil: 'networkidle', timeout: 45_000 });
      status = res?.status() ?? null;
      await page.waitForTimeout(1200);
    } catch (e) { problems.push(`navigation: ${e.message.slice(0, 150)}`); }
    const text = (await page.locator('body').innerText().catch(() => '')).slice(0, 4000);
    if (/Something went wrong|Application error|Unhandled Runtime Error|This page could not be found|404/i.test(text.slice(0, 1500))) problems.push('page shows an error/404 message');
    const h1 = await page.locator('h1').first().innerText().catch(() => '');
    if (outDir) await page.screenshot({ path: `${outDir}/${(g.name ?? 'p')}${route.replace(/[^a-z0-9]+/gi, '_')}.png` }).catch(() => {});
    report.push({ route: (g.name ? g.name + ' ' : '') + route, status, h1: h1.slice(0, 60), problems });
    page.off('console', onConsole); page.off('pageerror', onPageError); page.off('requestfailed', onFailed); page.off('response', onResponse);
  }
  await context.close();
}
await browser.close();
for (const r of report) console.log(`${r.problems.length ? '✗' : '✓'} ${String(r.status).padEnd(4)} ${r.route.padEnd(48)} ${r.h1 ?? ''}${r.problems.length ? '\n     - ' + r.problems.slice(0, 4).join('\n     - ') : ''}`);
