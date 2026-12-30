#!/usr/bin/env node
/**
 * Builds apps/web/.edge-assets — the Workers Static Assets directory for the edge worker (wrangler.jsonc).
 * Copies the output of the SAME `next build` that the Next.js server runs:
 *   .next/static/**  →  .edge-assets/_next/static/**   (hashed, immutable)
 *   public/**        →  .edge-assets/**
 * plus a _headers file with long-lived caching for the hashed build files.
 * Usage: pnpm edge:assets   (after `next build`)
 */
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, '.edge-assets');
const nextStatic = join(root, '.next', 'static');
const publicDir = join(root, 'public');

if (!existsSync(nextStatic)) {
  console.error('edge-assets: .next/static not found — run `next build` first.');
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, '_next'), { recursive: true });
cpSync(nextStatic, join(out, '_next', 'static'), { recursive: true });
if (existsSync(publicDir)) cpSync(publicDir, out, { recursive: true });

writeFileSync(
  join(out, '_headers'),
  ['/_next/static/*', '  Cache-Control: public, max-age=31536000, immutable', '  X-Content-Type-Options: nosniff', ''].join('\n'),
);
console.log(`edge-assets: wrote ${out}`);
