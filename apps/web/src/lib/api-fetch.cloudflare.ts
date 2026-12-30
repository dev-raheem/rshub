import 'server-only';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { headers } from 'next/headers';
import { fetchJsonWith } from './api-fetch-core';

/**
 * Cloudflare Workers build (DEPLOY_TARGET=cloudflare). The API is not on the public internet: it is
 * reached through the Workers VPC binding RSHUB_API (a private Cloudflare Tunnel), see worker.ts.
 * Without the binding (e.g. during `next build`) it falls back to a normal fetch of API_URL.
 * Exports must match api-fetch.ts.
 */
export { API_URL, ServerApiError, type CacheLife } from './api-fetch-core';

interface ApiBinding {
  fetch(input: string, init?: RequestInit): Promise<Response>;
}

function apiBinding(): ApiBinding | undefined {
  try {
    return (getCloudflareContext().env as { RSHUB_API?: ApiBinding }).RSHUB_API;
  } catch {
    return undefined; // not inside a Worker request (build time)
  }
}

async function clientIp(): Promise<string | null> {
  try {
    return (await headers()).get('cf-connecting-ip');
  } catch {
    return null;
  }
}

export async function fetchJson<T>(path: string, init?: RequestInit): Promise<T | null> {
  const api = apiBinding();
  if (!api) return fetchJsonWith<T>((url, i) => fetch(url, i), path, init);
  return fetchJsonWith<T>(
    async (url, i) => {
      // Workers' fetch rejects some `cache` modes, and `next` is a Next.js-only option.
      const { cache: _cache, next: _next, ...rest } = i as RequestInit & { next?: unknown };
      const h = new Headers(rest.headers);
      const ip = await clientIp();
      if (ip) h.set('x-forwarded-for', ip); // the API rate-limits and audits by client IP
      return api.fetch(url, { ...rest, headers: h });
    },
    path,
    init,
  );
}
