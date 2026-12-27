import 'server-only';

/** Low-level server-side JSON fetch against the RSHUB API (shared by both cache implementations). */
export const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

export type CacheLife = 'seconds' | 'minutes' | 'hours' | 'days';

export class ServerApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export async function fetchJson<T>(path: string, init?: RequestInit): Promise<T | null> {
  const res = await fetch(`${API_URL}/api/v1${path}`, { ...init, headers: { accept: 'application/json', ...init?.headers } });
  if (res.status === 404) return null;
  if (!res.ok) throw new ServerApiError(res.status, `API ${path} failed with ${res.status}`);
  return (await res.json()) as T;
}
