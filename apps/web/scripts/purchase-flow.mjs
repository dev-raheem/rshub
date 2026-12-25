#!/usr/bin/env node
/** End-to-end COD purchase in a real browser: login → product → add to cart → cart → checkout → place order. */
import { chromium } from '@playwright/test';

const [base = 'http://localhost:3100', slug, out = '.screenshots/flow'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('response', (r) => { if (r.url().includes('/api/v1/') && r.status() >= 400 && r.status() !== 401) errors.push(`${r.status()} ${r.request().method()} ${r.url().replace(base, '')}`); });
const shot = (n) => page.screenshot({ path: `${out}-${n}.png`, fullPage: false });
const step = (m) => console.log(`→ ${m}`);

step('login via UI');
await page.goto(`${base}/login`, { waitUntil: 'networkidle' });
await page.getByRole('tab', { name: /password/i }).first().click();
await page.locator('#identifier').fill('demo@rshub.local');
await page.locator('#password').fill('Demo@12345');
await page.locator('#password').press('Enter');
await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20_000 });
await shot('1-after-login');

step(`open product /p/${slug}`);
await page.goto(`${base}/p/${slug}`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /add to cart/i }).first().click();
await page.waitForTimeout(1500);
await shot('2-added');

step('cart');
await page.goto(`${base}/cart`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
await shot('3-cart');
const toCheckout = page.getByRole('link', { name: /checkout|place order|proceed/i }).or(page.getByRole('button', { name: /checkout|place order|proceed/i }));
await toCheckout.first().click();
await page.waitForURL(/\/checkout/, { timeout: 20_000 });
await page.waitForLoadState('networkidle');
await page.waitForTimeout(1500);
await shot('4-checkout');

step('choose COD and place order');
const cod = page.getByRole('radio', { name: /cash on delivery/i });
if ((await cod.count()) && !(await cod.first().isChecked().catch(() => false))) await page.getByText(/^cash on delivery$/i).first().click();
await page.waitForTimeout(1000);
const cont = page.getByRole('button', { name: /^(continue|deliver here|use this address|next)/i });
for (let i = 0; i < 3 && (await cont.count()); i++) { await cont.first().click().catch(() => {}); await page.waitForTimeout(800); }
await shot('5-before-place');
await page.getByRole('button', { name: /place order/i }).first().click();
await page.waitForURL(/\/orders\/.+\/success|\/account\/orders\//, { timeout: 30_000 });
await page.waitForLoadState('networkidle');
await page.waitForTimeout(1200);
await shot('6-success');
console.log('URL', page.url());
console.log('H1', await page.locator('h1').first().innerText().catch(() => ''));
console.log('ERRORS', JSON.stringify(errors));
await browser.close();
