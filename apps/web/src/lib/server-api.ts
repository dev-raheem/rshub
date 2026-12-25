import 'server-only';
import type { SessionUser } from '@rshub/shared';
import { cacheLife, cacheTag } from 'next/cache';
import { cookies } from 'next/headers';

/**
 * Server-side API access for Server Components.
 *  - getPublic(): cached ('use cache') public catalog data — products, categories, home, brands.
 *    Results become part of the static shell and revalidate per `life`.
 *  - getSession(): the signed-in user (reads cookies → dynamic; render inside <Suspense>).
 */
const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

export class ServerApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T | null> {
  const res = await fetch(`${API_URL}/api/v1${path}`, { ...init, headers: { accept: 'application/json', ...init?.headers } });
  if (res.status === 404) return null;
  if (!res.ok) throw new ServerApiError(res.status, `API ${path} failed with ${res.status}`);
  return (await res.json()) as T;
}

/** Cached public GET. Returns null on 404 (call notFound()). Tags let mutations revalidate. */
export async function getPublic<T>(path: string, opts: { tags?: string[]; life?: 'seconds' | 'minutes' | 'hours' | 'days' } = {}): Promise<T | null> {
  'use cache';
  const life = opts.life ?? 'minutes';
  if (life === 'seconds') cacheLife('seconds');
  else if (life === 'hours') cacheLife('hours');
  else if (life === 'days') cacheLife('days');
  else cacheLife('minutes');
  cacheTag('api', ...(opts.tags ?? []));
  return fetchJson<T>(path);
}

/** Uncached public GET (for per-request data like search results with arbitrary filters). */
export async function getPublicFresh<T>(path: string): Promise<T | null> {
  return fetchJson<T>(path, { cache: 'no-store' });
}

/** The current user from the session cookie (dynamic — use inside Suspense or dynamic routes). */
export async function getSession(): Promise<SessionUser | null> {
  const jar = await cookies();
  const sid = jar.get('rshub_sid')?.value;
  if (!sid) return null;
  try {
    const data = await fetchJson<{ user: SessionUser | null }>('/auth/session', {
      cache: 'no-store',
      headers: { cookie: `rshub_sid=${encodeURIComponent(sid)}` },
    });
    return data?.user ?? null;
  } catch {
    return null;
  }
}
