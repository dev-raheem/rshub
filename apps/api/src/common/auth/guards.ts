import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permission } from '@rshub/shared';
import { CryptoService } from '../crypto/crypto.service.js';
import { AppException, ErrorCode } from '../errors/app-exception.js';
import { RequestContext } from '../http/request-context.js';
import { type AuthedRequest, CSRF_COOKIE, CSRF_HEADER, SESSION_COOKIE } from './auth-context.js';
import { IS_PUBLIC, PERMISSIONS_KEY, SELLER_KEY, SKIP_CSRF, type SellerRequirement } from './decorators.js';
import { SessionService } from './session.service.js';
import { UserContextService } from './user-context.service.js';

function bearerToken(req: AuthedRequest): string | null {
  const h = req.header('authorization');
  if (!h) return null;
  const [scheme, token] = h.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token.trim() : null;
}

/**
 * Global guard #1 — resolves the session (cookie or Bearer) into `req.auth`.
 * Secure by default: every route requires a session unless decorated with @Public().
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly users: UserContextService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true;
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);

    const bearer = bearerToken(req);
    const cookieToken = (req.cookies?.[SESSION_COOKIE] as string | undefined) ?? null;
    const token = bearer ?? cookieToken;
    if (token) {
      const resolved = await this.sessions.resolve(token);
      if (resolved) {
        const user = await this.users.load(resolved.userId);
        if (user && user.status === 'ACTIVE') {
          req.auth = { user, sessionId: resolved.sessionId, via: bearer ? 'bearer' : 'cookie' };
          RequestContext.setUser(user.id);
        }
      }
    }
    if (!req.auth && !isPublic) throw AppException.unauthenticated();
    return true;
  }
}

/**
 * Global guard #2 — double-submit CSRF protection for cookie-authenticated, state-changing requests.
 * The `rshub_csrf` cookie (readable by our own JS only, SameSite=Lax) must match the X-CSRF-Token header.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly crypto: CryptoService,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    if (ctx.getType() !== 'http') return true;
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
    if (req.auth?.via !== 'cookie') return true;
    if (this.reflector.getAllAndOverride<boolean>(SKIP_CSRF, [ctx.getHandler(), ctx.getClass()])) return true;
    const cookie = req.cookies?.[CSRF_COOKIE] as string | undefined;
    const header = req.header(CSRF_HEADER);
    if (!cookie || !header || !this.crypto.safeEqual(cookie, header)) {
      throw AppException.forbidden('Security check failed. Please refresh the page and try again.', ErrorCode.CSRF_FAILED);
    }
    return true;
  }
}

/** Global guard #3 — RBAC permissions and seller-ownership requirements. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    if (ctx.getType() !== 'http') return true;
    const targets = [ctx.getHandler(), ctx.getClass()];
    const required = this.reflector.getAllAndMerge<Permission[]>(PERMISSIONS_KEY, targets) ?? [];
    const seller = this.reflector.getAllAndOverride<SellerRequirement | undefined>(SELLER_KEY, targets);
    if (required.length === 0 && !seller) return true;

    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const user = req.auth?.user;
    if (!user) throw AppException.unauthenticated();

    if (required.length > 0) {
      const has = new Set(user.permissions);
      const missing = required.filter((p) => !has.has(p));
      if (missing.length > 0) throw AppException.forbidden();
    }
    if (seller) {
      if (!user.seller) throw AppException.forbidden('A seller account is required. Register as a seller first.');
      if (!seller.allowUnapproved && user.seller.status !== 'APPROVED') {
        throw AppException.forbidden(
          user.seller.status === 'SUSPENDED'
            ? 'Your seller account is suspended. Contact RSHUB seller support.'
            : 'Your seller account is awaiting approval. You can sell once our team verifies your KYC.',
          ErrorCode.SELLER_NOT_APPROVED,
        );
      }
    }
    return true;
  }
}
