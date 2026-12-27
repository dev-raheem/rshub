import 'server-only';
import type { SessionUser } from '@rshub/shared';
import { cookies } from 'next/headers';
import { fetchJson, ServerApiError, type CacheLife } from './api-fetch';
import { cachedPublicJson } from './cached';

export { ServerApiError };

/**
 * Server-side API access for Server Components.
 *  - getPublic(): cached ('use cache') public catalog data — products, categories, home, brands.
 *    Results become part of the static shell and revalidate per `life`.
 *  - getSession(): the signed-in user (reads cookies → dynamic; render inside <Suspense>).
 */
/** Cached public GET. Returns null on 404 (call notFound()). Tags let mutations revalidate. */
export async function getPublic<T>(path: string, opts: { tags?: string[]; life?: CacheLife } = {}): Promise<T | null> {
  return cachedPublicJson<T>(path, opts.life ?? 'minutes', opts.tags ?? []);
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
