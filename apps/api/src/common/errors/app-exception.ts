import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Machine-readable error codes returned in ApiErrorBody.code.
 * Clients branch on `code`, never on `message`.
 */
export const ErrorCode = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  BAD_REQUEST: 'BAD_REQUEST',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  CSRF_FAILED: 'CSRF_FAILED',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  NOT_CONFIGURED: 'INTEGRATION_NOT_CONFIGURED',
  UNSUPPORTED_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
  // auth
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  ACCOUNT_SUSPENDED: 'ACCOUNT_SUSPENDED',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  PHONE_TAKEN: 'PHONE_TAKEN',
  INVALID_OTP: 'INVALID_OTP',
  OTP_EXPIRED: 'OTP_EXPIRED',
  OTP_COOLDOWN: 'OTP_COOLDOWN',
  NAME_REQUIRED: 'NAME_REQUIRED',
  INVALID_TOKEN: 'INVALID_TOKEN',
  // commerce
  OUT_OF_STOCK: 'OUT_OF_STOCK',
  PRICE_CHANGED: 'PRICE_CHANGED',
  CART_EMPTY: 'CART_EMPTY',
  COUPON_INVALID: 'COUPON_INVALID',
  COD_UNAVAILABLE: 'COD_UNAVAILABLE',
  PAYMENT_FAILED: 'PAYMENT_FAILED',
  PAYMENT_VERIFICATION_FAILED: 'PAYMENT_VERIFICATION_FAILED',
  INVALID_STATUS_TRANSITION: 'INVALID_STATUS_TRANSITION',
  NOT_CANCELLABLE: 'NOT_CANCELLABLE',
  NOT_RETURNABLE: 'NOT_RETURNABLE',
  // sellers
  SELLER_NOT_APPROVED: 'SELLER_NOT_APPROVED',
  SELLER_EXISTS: 'SELLER_EXISTS',
  // uploads
  INVALID_FILE: 'INVALID_FILE',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode] | (string & {});

export class AppException extends HttpException {
  constructor(
    status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super({ code, message, details }, status);
  }

  static badRequest(message: string, code: ErrorCode = ErrorCode.BAD_REQUEST, details?: unknown) {
    return new AppException(HttpStatus.BAD_REQUEST, code, message, details);
  }
  static unauthenticated(message = 'Please sign in to continue.') {
    return new AppException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, message);
  }
  static forbidden(message = 'You do not have permission to perform this action.', code: ErrorCode = ErrorCode.FORBIDDEN) {
    return new AppException(HttpStatus.FORBIDDEN, code, message);
  }
  static notFound(what = 'Resource') {
    return new AppException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, `${what} not found.`);
  }
  static conflict(message: string, code: ErrorCode = ErrorCode.CONFLICT, details?: unknown) {
    return new AppException(HttpStatus.CONFLICT, code, message, details);
  }
  static unprocessable(message: string, code: ErrorCode, details?: unknown) {
    return new AppException(HttpStatus.UNPROCESSABLE_ENTITY, code, message, details);
  }
  static tooMany(message: string, code: ErrorCode = ErrorCode.RATE_LIMITED, details?: unknown) {
    return new AppException(HttpStatus.TOO_MANY_REQUESTS, code, message, details);
  }
  /** An integration (SMTP, MSG91, Razorpay…) has no credentials configured. */
  static notConfigured(integration: string) {
    return new AppException(
      HttpStatus.SERVICE_UNAVAILABLE,
      ErrorCode.NOT_CONFIGURED,
      `${integration} is not configured on this server. Ask an administrator to add its credentials.`,
    );
  }
  static unavailable(message: string) {
    return new AppException(HttpStatus.SERVICE_UNAVAILABLE, ErrorCode.SERVICE_UNAVAILABLE, message);
  }
}
