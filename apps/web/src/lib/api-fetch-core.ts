/** Shared pieces of the server-side API client (api-fetch.ts and its Cloudflare variant). */
export const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

export type CacheLife = 'seconds' | 'minutes' | 'hours' | 'days';

export class ServerApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export async function fetchJsonWith<T>(fetcher: Fetcher, path: string, init?: RequestInit): Promise<T | null> {
  const res = await fetcher(`${API_URL}/api/v1${path}`, { ...init, headers: { accept: 'application/json', ...init?.headers } });
  if (res.status === 404) return null;
  if (!res.ok) throw new ServerApiError(res.status, `API ${path} failed with ${res.status}`);
  return (await res.json()) as T;
}
