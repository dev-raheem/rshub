import type { Permission, SellerStatus } from '@rshub/shared';
import type { Request } from 'express';

/** The authenticated principal attached to `req.auth` by AuthGuard. */
export interface AuthUser {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  avatarUrl: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
  emailVerified: boolean;
  phoneVerified: boolean;
  roles: string[];
  permissions: Permission[];
  isAdmin: boolean;
  seller: { id: string; storeName: string; slug: string; status: SellerStatus } | null;
  personalizationEnabled: boolean;
  marketingOptIn: boolean;
  createdAt: string;
}

export interface AuthContext {
  user: AuthUser;
  sessionId: string;
  /** how the session token arrived — CSRF protection applies to cookie sessions only */
  via: 'cookie' | 'bearer';
}

export type AuthedRequest = Request & { auth?: AuthContext; requestId?: string; rawBody?: Buffer };

export const SESSION_COOKIE = 'rshub_sid';
export const CSRF_COOKIE = 'rshub_csrf';
export const CSRF_HEADER = 'x-csrf-token';
/** mobile clients send `X-Client: mobile` to receive the session token in the response body */
export const CLIENT_HEADER = 'x-client';
