import { asApiError, friendlyError } from '../account/errors';

/**
 * Customer-facing copy for auth error codes (the API's `code` is the contract; messages are ours).
 * ACCOUNT_LOCKED keeps the server text because it carries the remaining lock time.
 */
const AUTH_MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: 'That email/mobile and password don’t match. Please check and try again.',
  ACCOUNT_SUSPENDED: 'This account is suspended. Please contact RSHUB support for help.',
  INVALID_OTP: 'That code is incorrect. Check the SMS and try again.',
  OTP_EXPIRED: 'This code has expired or had too many attempts. Request a new code.',
  EMAIL_TAKEN: 'An account with this email already exists. Try signing in instead.',
  PHONE_TAKEN: 'This mobile number is already linked to another account.',
  INVALID_TOKEN: 'This link is invalid or has expired. Please request a new one.',
  NAME_REQUIRED: 'Looks like you’re new here. Tell us your name to create your account.',
  RATE_LIMITED: 'Too many attempts. Please wait a little while and try again.',
  UNAUTHENTICATED: 'Please sign in to continue.',
};

export function retryAfterSeconds(err: unknown): number | null {
  const details = asApiError(err)?.details;
  if (details && typeof details === 'object' && !Array.isArray(details)) {
    const v = (details as { retryAfterSeconds?: unknown }).retryAfterSeconds;
    if (typeof v === 'number' && Number.isFinite(v)) return Math.max(1, Math.ceil(v));
  }
  return null;
}

export function authErrorMessage(err: unknown): string {
  const api = asApiError(err);
  if (!api) return friendlyError(err);
  if (api.code === 'OTP_COOLDOWN') {
    const s = retryAfterSeconds(err);
    return s ? `Please wait ${s} seconds before requesting another code.` : 'Please wait a few seconds before requesting another code.';
  }
  if (api.code === 'ACCOUNT_LOCKED') {
    return api.message || 'Too many failed attempts. Please try again later or reset your password.';
  }
  return AUTH_MESSAGES[api.code] ?? friendlyError(err);
}

/** Which form field a conflict belongs to, so it can be shown inline. */
export function authErrorField(err: unknown): 'email' | 'phone' | null {
  const code = asApiError(err)?.code;
  if (code === 'EMAIL_TAKEN') return 'email';
  if (code === 'PHONE_TAKEN') return 'phone';
  return null;
}
