/**
 * RSHUB edge worker — Cloudflare Workers (Free plan), wrangler.jsonc → "main".
 *
 * The Free plan allows ~10 ms of CPU per request, far too little to render Next.js pages, so this Worker
 * renders nothing. It only:
 *   - serves the build's static files (/_next/static, public/) from Workers Static Assets — those requests
 *     never invoke this code (see "assets" in wrangler.jsonc);
 *   - forwards /api/v1/* and /media/* to the NestJS API  (VPC binding RSHUB_API → 127.0.0.1:4100);
 *   - forwards everything else to the Next.js server     (VPC binding RSHUB_WEB → 127.0.0.1:3200).
 * Both bindings reach the API machine through the private Cloudflare Tunnel "rshub-api"; neither service
 * has a public hostname, so this Worker is the only way in.
 */

interface Fetcher {
  fetch(request: Request): Promise<Response>;
}
interface Env {
  RSHUB_API: Fetcher;
  RSHUB_WEB: Fetcher;
}

/** Internal origins the proxied requests are addressed to; each VPC service decides the real host/port. */
const API_ORIGIN = 'http://rshub-api.internal';
const WEB_ORIGIN = 'http://rshub-web.internal';
/** Give up waiting for response headers after this long (the body may stream for longer, e.g. AI chat). */
const HEADERS_TIMEOUT_MS = 30_000;

function isApiPath(pathname: string): boolean {
  // Route on the decoded path so percent-encoded variants (/%61pi/v1/...) cannot reach a different origin.
  let p = pathname;
  try {
    p = decodeURIComponent(pathname);
  } catch {
    /* malformed escape: keep the raw path */
  }
  return p === '/api/v1' || p.startsWith('/api/v1/') || p === '/media' || p.startsWith('/media/');
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`origin did not respond within ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function buildRequest(request: Request, url: URL, origin: string): Request {
  const headers = new Headers(request.headers);
  // Origins trust exactly one proxy hop: replace, never append, whatever chain the client sent.
  headers.set('x-forwarded-for', request.headers.get('cf-connecting-ip') ?? '');
  headers.set('x-forwarded-proto', 'https');
  headers.set('x-forwarded-host', url.host);
  const init: RequestInit = { method: request.method, headers, redirect: 'manual' };
  if (request.method !== 'GET' && request.method !== 'HEAD') init.body = request.body;
  return new Request(`${origin}${url.pathname}${url.search}`, init);
}

async function forward(request: Request, url: URL, binding: Fetcher, origin: string): Promise<Response> {
  const idempotent = request.method === 'GET' || request.method === 'HEAD';
  try {
    return await withTimeout(binding.fetch(buildRequest(request, url, origin)), HEADERS_TIMEOUT_MS);
  } catch (err) {
    if (!idempotent) throw err;
    // One retry for safe requests (e.g. a tunnel connection being re-established); never for writes.
    await new Promise((r) => setTimeout(r, 250));
    return withTimeout(binding.fetch(buildRequest(request, url, origin)), HEADERS_TIMEOUT_MS);
  }
}

const UNAVAILABLE_MESSAGE = 'RSHUB is temporarily unavailable. Please try again in a minute.';

function unavailable(request: Request, api: boolean): Response {
  const headers = { 'retry-after': '30', 'cache-control': 'no-store' };
  // Same body shape as the API's own errors, so the web and mobile clients show the message.
  if (api) return Response.json({ statusCode: 503, code: 'SERVICE_UNAVAILABLE', message: UNAVAILABLE_MESSAGE }, { status: 503, headers });
  const wantsHtml = (request.headers.get('accept') ?? '').includes('text/html') && !request.headers.has('rsc');
  if (!wantsHtml) return new Response(UNAVAILABLE_MESSAGE, { status: 503, headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>RSHUB — back in a minute</title><meta name="robots" content="noindex">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#0b1b3f;color:#fff;text-align:center;padding:24px}
h1{font-size:28px;margin:0 0 8px}p{color:#c9d3ea;margin:0 0 20px}a{display:inline-block;background:#f97316;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:600}</style>
</head><body><main><h1>We'll be right back</h1><p>${UNAVAILABLE_MESSAGE}</p><a href="">Try again</a></main></body></html>`;
  return new Response(html, { status: 503, headers: { ...headers, 'content-type': 'text/html; charset=utf-8' } });
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.protocol === 'http:') {
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }
    const api = isApiPath(url.pathname);
    try {
      return api ? await forward(request, url, env.RSHUB_API, API_ORIGIN) : await forward(request, url, env.RSHUB_WEB, WEB_ORIGIN);
    } catch (err) {
      console.error(`RSHUB ${api ? 'API' : 'web'} origin unreachable through the tunnel`, err);
      return unavailable(request, api);
    }
  },
};

export default worker;
