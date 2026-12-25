/**
 * Framework-free helpers for reading API errors. They duck-type `ApiError` from `@/lib/api`
 * (status + code + message + details) so they stay unit-testable without the browser client.
 */
export interface ApiErrorLike {
  status: number;
  code: string;
  message: string;
  details?: unknown;
}

export function asApiError(err: unknown): ApiErrorLike | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as Partial<ApiErrorLike>;
  if (typeof e.status === 'number' && typeof e.code === 'string' && typeof e.message === 'string') {
    return { status: e.status, code: e.code, message: e.message, details: e.details };
  }
  return null;
}

export function errorCode(err: unknown): string | null {
  return asApiError(err)?.code ?? null;
}

/** First validation message per field from a VALIDATION_FAILED body (`details: [{ path, message }]`). */
export function fieldErrorsOf(err: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  const details = asApiError(err)?.details;
  if (Array.isArray(details)) {
    for (const d of details as { path?: unknown; message?: unknown }[]) {
      if (typeof d?.path === 'string' && d.path && typeof d.message === 'string' && !out[d.path]) out[d.path] = d.message;
    }
  }
  return out;
}

/** A network failure (fetch rejected before any response). */
export function isNetworkError(err: unknown): boolean {
  return err instanceof TypeError && !asApiError(err);
}

/** Friendly text for any thrown value; prefers the server's message (they are written for customers). */
export function friendlyError(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const api = asApiError(err);
  if (api) {
    if (api.code === 'CSRF_FAILED') return 'Your session expired. Refresh the page and try again.';
    if (api.code === 'RATE_LIMITED' && !api.message) return 'Too many attempts. Please wait a moment and try again.';
    if (api.status >= 500 && api.code !== 'INTEGRATION_NOT_CONFIGURED') return 'Our servers are having a moment. Please try again shortly.';
    return api.message || fallback;
  }
  if (isNetworkError(err)) return 'Could not reach RSHUB. Check your internet connection and try again.';
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

/**
 * Accept either a plain array or a Paginated<T> body. Several account endpoints (returns, reviews,
 * tickets) are documented without an exact envelope, so the UI tolerates both.
 */
export interface PageOf<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export function normalizeList<T>(res: unknown, fallbackPageSize = 20): PageOf<T> {
  if (Array.isArray(res)) {
    return { items: res as T[], page: 1, pageSize: res.length || fallbackPageSize, total: res.length, totalPages: 1 };
  }
  if (res && typeof res === 'object' && Array.isArray((res as { items?: unknown }).items)) {
    const r = res as Partial<PageOf<T>> & { items: T[] };
    const pageSize = typeof r.pageSize === 'number' && r.pageSize > 0 ? r.pageSize : fallbackPageSize;
    const total = typeof r.total === 'number' ? r.total : r.items.length;
    return {
      items: r.items,
      page: typeof r.page === 'number' ? r.page : 1,
      pageSize,
      total,
      totalPages: typeof r.totalPages === 'number' ? r.totalPages : Math.max(1, Math.ceil(total / pageSize)),
    };
  }
  return { items: [], page: 1, pageSize: fallbackPageSize, total: 0, totalPages: 1 };
}
