import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  otpRequestSchema,
  otpVerifySchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  type LoginInput,
  type OtpRequestInput,
  type OtpVerifyInput,
  type RegisterInput,
  type SessionInfo,
} from '@rshub/shared';
import type { CookieOptions, Response } from 'express';
import type { z } from 'zod';
import {
  type AuthContext,
  type AuthedRequest,
  CLIENT_HEADER,
  CSRF_COOKIE,
  SESSION_COOKIE,
} from '../../common/auth/auth-context.js';
import { Auth, Public } from '../../common/auth/decorators.js';
import { SessionService } from '../../common/auth/session.service.js';
import { UserContextService } from '../../common/auth/user-context.service.js';
import { CryptoService } from '../../common/crypto/crypto.service.js';
import { AppException } from '../../common/errors/app-exception.js';
import { AppConfig } from '../../config/app-config.js';
import { AuthService, type IssuedSession } from './auth.service.js';

const STRICT = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly users: UserContextService,
    private readonly crypto: CryptoService,
    private readonly config: AppConfig,
  ) {}

  private cookieBase(): CookieOptions {
    return {
      secure: this.config.isProd,
      sameSite: 'lax',
      path: '/',
      domain: this.config.env.COOKIE_DOMAIN || undefined,
    };
  }

  private isMobile(req: AuthedRequest): boolean {
    return (req.header(CLIENT_HEADER) ?? '').toLowerCase() === 'mobile';
  }

  /** Web: httpOnly session cookie + readable CSRF cookie. Mobile: token in body only. */
  private respond(req: AuthedRequest, res: Response, s: IssuedSession) {
    const mobile = this.isMobile(req);
    if (!mobile) {
      const maxAge = s.expiresAt.getTime() - Date.now();
      res.cookie(SESSION_COOKIE, s.token, { ...this.cookieBase(), httpOnly: true, maxAge });
      res.cookie(CSRF_COOKIE, this.crypto.randomToken(24), { ...this.cookieBase(), httpOnly: false, maxAge });
    }
    return this.auth.toResponse(s, mobile);
  }

  /** Issues/refreshes the CSRF cookie (call once on app load). */
  @Public()
  @Get('csrf')
  csrf(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const existing = req.cookies?.[CSRF_COOKIE] as string | undefined;
    const token = existing && existing.length >= 24 ? existing : this.crypto.randomToken(24);
    res.cookie(CSRF_COOKIE, token, { ...this.cookieBase(), httpOnly: false, maxAge: 30 * 86_400_000 });
    return { csrfToken: token };
  }

  /** Current session or null — never 401 (convenient for page loads). */
  @Public()
  @Get('session')
  session(@Req() req: AuthedRequest) {
    return { user: req.auth ? this.users.toSessionUser(req.auth.user) : null };
  }

  @Get('me')
  me(@Auth() auth: AuthContext) {
    return this.users.toSessionUser(auth.user);
  }

  @Public()
  @Throttle(STRICT)
  @Post('register')
  async register(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response, @Body({ schema: registerSchema }) body: RegisterInput) {
    return this.respond(req, res, await this.auth.register(body));
  }

  @Public()
  @Throttle(STRICT)
  @Post('login')
  @HttpCode(200)
  async login(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response, @Body({ schema: loginSchema }) body: LoginInput) {
    return this.respond(req, res, await this.auth.login(body));
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    if (req.auth) await this.sessions.revoke(req.auth.sessionId);
    res.clearCookie(SESSION_COOKIE, this.cookieBase());
  }

  @Public()
  @Throttle(STRICT)
  @Post('otp/request')
  @HttpCode(200)
  async requestOtp(@Req() req: AuthedRequest, @Body({ schema: otpRequestSchema }) body: OtpRequestInput) {
    return this.auth.requestOtp(body, req.auth?.user.id);
  }

  /** LOGIN: signs in (creating the account if new). VERIFY_PHONE: attaches a verified number to the current account. */
  @Public()
  @Throttle(STRICT)
  @Post('otp/verify')
  @HttpCode(200)
  async verifyOtp(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response, @Body({ schema: otpVerifySchema }) body: OtpVerifyInput) {
    if (body.purpose === 'VERIFY_PHONE') {
      if (!req.auth) throw AppException.unauthenticated();
      await this.auth.verifyPhoneForUser(req.auth.user.id, body.phone, body.code);
      const user = await this.users.load(req.auth.user.id);
      return { user: user ? this.users.toSessionUser(user) : null };
    }
    return this.respond(req, res, await this.auth.verifyOtpLogin(body));
  }

  @Public()
  @Throttle(STRICT)
  @Post('email/verify')
  @HttpCode(204)
  async verifyEmail(@Body({ schema: verifyEmailSchema }) body: z.infer<typeof verifyEmailSchema>) {
    await this.auth.verifyEmail(body.token);
  }

  @Throttle(STRICT)
  @Post('email/resend')
  @HttpCode(204)
  async resendVerification(@Auth() auth: AuthContext) {
    await this.auth.sendVerificationEmail(auth.user.id);
  }

  @Public()
  @Throttle(STRICT)
  @Post('password/forgot')
  @HttpCode(204)
  async forgot(@Body({ schema: forgotPasswordSchema }) body: z.infer<typeof forgotPasswordSchema>) {
    await this.auth.forgotPassword(body.email);
  }

  @Public()
  @Throttle(STRICT)
  @Post('password/reset')
  @HttpCode(204)
  async reset(@Body({ schema: resetPasswordSchema }) body: z.infer<typeof resetPasswordSchema>) {
    await this.auth.resetPassword(body.token, body.password);
  }

  @Throttle(STRICT)
  @Post('password/change')
  @HttpCode(204)
  async change(@Auth() auth: AuthContext, @Body({ schema: changePasswordSchema }) body: z.infer<typeof changePasswordSchema>) {
    await this.auth.changePassword(auth.user.id, auth.sessionId, body.currentPassword, body.newPassword);
  }

  @Get('sessions')
  async listSessions(@Auth() auth: AuthContext): Promise<SessionInfo[]> {
    const rows = await this.sessions.list(auth.user.id);
    return rows.map((s) => ({
      id: s.id,
      current: s.id === auth.sessionId,
      ip: s.ip,
      userAgent: s.userAgent,
      createdAt: s.createdAt.toISOString(),
      lastSeenAt: s.lastSeenAt.toISOString(),
    }));
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  async revokeSession(@Auth() auth: AuthContext, @Param('id') id: string) {
    const mine = (await this.sessions.list(auth.user.id)).some((s) => s.id === id);
    if (!mine) throw AppException.notFound('Session');
    await this.sessions.revoke(id);
  }
}
