import { ApiError } from '@/lib/api';

/** Server-side field errors (VALIDATION_FAILED details) keyed by dotted path. */
export function serverFieldErrors(err: unknown): Record<string, string> {
  return err instanceof ApiError ? err.fieldErrors() : {};
}

export function isApiError(err: unknown, code: string): err is ApiError {
  return err instanceof ApiError && err.code === code;
}

export function apiStatus(err: unknown): number | null {
  return err instanceof ApiError ? err.status : null;
}

export { issuesToFieldErrors } from './issues';
