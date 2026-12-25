import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Permission } from '@rshub/shared';
import { AppException } from '../errors/app-exception.js';
import type { AuthContext, AuthUser, AuthedRequest } from './auth-context.js';

export const IS_PUBLIC = 'rshub:isPublic';
export const PERMISSIONS_KEY = 'rshub:permissions';
export const SELLER_KEY = 'rshub:seller';
export const SKIP_CSRF = 'rshub:skipCsrf';

/** Route is reachable without a session (a session is still resolved if present). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Require ALL listed RBAC permissions (admin panel endpoints). */
export const RequirePermissions = (...permissions: Permission[]) => SetMetadata(PERMISSIONS_KEY, permissions);

export interface SellerRequirement {
  /** allow sellers whose KYC is still pending/rejected (onboarding endpoints) */
  allowUnapproved?: boolean;
}
/** Require the caller to own a seller account (APPROVED unless allowUnapproved). */
export const RequireSeller = (opts: SellerRequirement = {}) => SetMetadata(SELLER_KEY, opts);

/** Disable CSRF checks (only for server-to-server endpoints such as payment webhooks). */
export const SkipCsrf = () => SetMetadata(SKIP_CSRF, true);

/** Injects the authenticated user (throws 401 if absent — use on non-public routes). */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!req.auth) throw AppException.unauthenticated();
  return req.auth.user;
});

/** Injects the authenticated user or null (for @Public routes with optional personalisation). */
export const OptionalUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser | null => {
  return ctx.switchToHttp().getRequest<AuthedRequest>().auth?.user ?? null;
});

/** Injects the full auth context (user + session id + transport). */
export const Auth = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthContext => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!req.auth) throw AppException.unauthenticated();
  return req.auth;
});

/** Injects the caller's seller id (use together with @RequireSeller()). */
export const CurrentSellerId = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  const sellerId = req.auth?.user.seller?.id;
  if (!sellerId) throw AppException.forbidden('A seller account is required.');
  return sellerId;
});
