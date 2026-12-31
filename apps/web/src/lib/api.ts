'use client';

import type { ApiErrorBody } from '@rshub/shared';

/**
 * Browser API client. Calls go to same-origin /api/v1/* (rewritten by next.config.ts to the NestJS
 * API), so the httpOnly session cookie is first-party. Mutating requests send the CSRF double-submit
 * header read from the `rshub_csrf` cookie.
 */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
  /** first validation message per field, for forms */
  fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    if (Array.isArray(this.details)) {
      for (const d of this.details as { path?: string; message?: string }[]) {
        if (d.path && d.message && !out[d.path]) out[d.path] = d.message;
      }
    }
    return out;
  }
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]!) : null;
}

let csrfPromise: Promise<string> | null = null;
async function csrfToken(): Promise<string> {
  const existing = readCookie('rshub_csrf');
  if (existing) return existing;
  csrfPromise ??= fetch('/api/v1/auth/csrf', { credentials: 'include' })
    .then((r) => r.json() as Promise<{ csrfToken: string }>)
    .then((b) => b.csrfToken)
    .finally(() => {
      csrfPromise = null;
    });
  return csrfPromise;
}

export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined | (string | number)[]>;
  headers?: Record<string, string>;
  /** sets the Idempotency-Key header (place order) */
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export function buildQuery(query?: ApiOptions['query']): string {
  if (!query) return '';
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) v.forEach((x) => sp.append(k, String(x)));
    else sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export async function api<T = unknown>(path: string, opts: ApiOptions = {}): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined ? 'POST' : 'GET');
  const headers: Record<string, string> = { accept: 'application/json', ...opts.headers };
  let body: BodyInit | undefined;
  if (opts.body instanceof FormData) body = opts.body;
  else if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  if (method !== 'GET') headers['x-csrf-token'] = await csrfToken();
  if (opts.idempotencyKey) headers['idempotency-key'] = opts.idempotencyKey;

  const res = await fetch(`/api/v1${path}${buildQuery(opts.query)}`, { method, headers, body, credentials: 'include', signal: opts.signal });
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown;
  try {
    data = text ? (JSON.parse(text) as unknown) : undefined;
  } catch {
    data = undefined; // e.g. an HTML error page from the edge when the origin is unreachable
  }
  if (!res.ok) {
    const e = (data ?? {}) as Partial<ApiErrorBody>;
    throw new ApiError(res.status, e.code ?? 'ERROR', e.message ?? fallbackErrorMessage(res.status), e.details, e.requestId);
  }
  if (data === undefined && text) throw new ApiError(res.status, 'BAD_RESPONSE', fallbackErrorMessage(502));
  return data as T;
}

/** Message for error responses that carry no JSON body. */
export function fallbackErrorMessage(status: number): string {
  if (status === 502 || status === 503 || status === 504) return 'RSHUB is temporarily unavailable. Please try again in a minute.';
  if (status === 429) return 'Too many requests. Please slow down and try again shortly.';
  return `Request failed (${status}). Please try again.`;
}

/** Upload a file (multipart) — e.g. api.upload('/uploads/images?purpose=review', file). */
export async function uploadFile<T = { url: string; key: string; width: number; height: number }>(path: string, file: File): Promise<T> {
  const fd = new FormData();
  fd.append('file', file);
  return api<T>(path, { method: 'POST', body: fd });
}

/** Human readable message for any thrown error. */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}
