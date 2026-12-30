import { Injectable, Logger } from '@nestjs/common';
import {
  LIMITS,
  normalizeIndianPhone,
  type AuthResponse,
  type LoginInput,
  type OtpRequestInput,
  type OtpVerifyInput,
  type RegisterInput,
} from '@rshub/shared';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { SessionService } from '../../common/auth/session.service.js';
import { UserContextService } from '../../common/auth/user-context.service.js';
import { AuditService } from '../../common/audit/audit.service.js';
import { CryptoService } from '../../common/crypto/crypto.service.js';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { renderEmail } from '../../common/messaging/email-template.js';
import { MailService } from '../../common/messaging/mail.service.js';
import { SmsService } from '../../common/messaging/sms.service.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { RedisService } from '../../common/redis/redis.service.js';
import { AppConfig } from '../../config/app-config.js';
import { PasswordService } from './password.service.js';

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const OTP_HOURLY_LIMIT = 5;

export interface IssuedSession {
  token: string;
  sessionId: string;
  expiresAt: Date;
  user: AuthUser;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly crypto: CryptoService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly users: UserContextService,
    private readonly mail: MailService,
    private readonly sms: SmsService,
    private readonly audit: AuditService,
    private readonly config: AppConfig,
  ) {}

  // ── registration & login ─────────────────────────────────────────────────
  async register(input: RegisterInput): Promise<IssuedSession> {
    const [emailTaken, phoneTaken] = await Promise.all([
      this.prisma.user.findUnique({ where: { email: input.email }, select: { id: true } }),
      input.phone ? this.prisma.user.findUnique({ where: { phone: input.phone }, select: { id: true } }) : null,
    ]);
    if (emailTaken) throw AppException.conflict('An account with this email already exists. Try signing in.', ErrorCode.EMAIL_TAKEN);
    if (phoneTaken) throw AppException.conflict('This mobile number is linked to another account.', ErrorCode.PHONE_TAKEN);

    const customerRole = await this.prisma.role.findUnique({ where: { key: 'CUSTOMER' }, select: { id: true } });
    const user = await this.prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        phone: input.phone ?? null,
        passwordHash: await this.passwords.hash(input.password),
        marketingOptIn: input.marketingOptIn ?? false,
        roles: customerRole ? { create: { roleId: customerRole.id } } : undefined,
      },
    });
    await this.audit.record({ action: 'auth.register', entityType: 'User', entityId: user.id, actorId: user.id });
    await this.sendVerificationEmail(user.id).catch((err: Error) => this.logger.warn(`verification email failed: ${err.message}`));
    return this.issue(user.id);
  }

  async login(input: LoginInput): Promise<IssuedSession> {
    const identifier = input.identifier.trim();
    const phone = normalizeIndianPhone(identifier);
    const user = await this.prisma.user.findFirst({
      where: phone ? { phone } : { email: identifier.toLowerCase() },
    });
    if (user?.lockedUntil && user.lockedUntil > new Date()) {
      throw AppException.tooMany(
        `Too many failed attempts. Try again after ${Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000)} minute(s) or reset your password.`,
        ErrorCode.ACCOUNT_LOCKED,
      );
    }
    const ok = await this.passwords.verify(user?.passwordHash, input.password);
    if (!user || !ok) {
      if (user) {
        const failed = user.failedLoginCount + 1;
        await this.prisma.user.update({
          where: { id: user.id },
          data: { failedLoginCount: failed, lockedUntil: failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null },
        });
        if (failed >= MAX_FAILED_LOGINS) await this.audit.record({ action: 'auth.locked', entityType: 'User', entityId: user.id, actorId: null });
      }
      throw AppException.unprocessable('Incorrect email/mobile or password.', ErrorCode.INVALID_CREDENTIALS);
    }
    if (user.status !== 'ACTIVE') {
      throw AppException.forbidden('This account is suspended. Contact RSHUB support for help.', ErrorCode.ACCOUNT_SUSPENDED);
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() } });
    return this.issue(user.id);
  }

  async issue(userId: string): Promise<IssuedSession> {
    const { token, sessionId, expiresAt } = await this.sessions.create(userId);
    await this.users.invalidate(userId);
    const user = await this.users.load(userId);
    if (!user) throw AppException.unauthenticated();
    return { token, sessionId, expiresAt, user };
  }

  toResponse(s: IssuedSession, includeToken: boolean): AuthResponse {
    return { user: this.users.toSessionUser(s.user), expiresAt: s.expiresAt.toISOString(), ...(includeToken ? { token: s.token } : {}) };
  }

  // ── OTP ──────────────────────────────────────────────────────────────────
  async requestOtp(input: OtpRequestInput, currentUserId?: string): Promise<{ expiresInSeconds: number; resendInSeconds: number }> {
    if (input.purpose === 'VERIFY_PHONE' && !currentUserId) throw AppException.unauthenticated();
    if (input.purpose === 'VERIFY_PHONE') {
      const other = await this.prisma.user.findUnique({ where: { phone: input.phone }, select: { id: true } });
      if (other && other.id !== currentUserId) throw AppException.conflict('This mobile number is linked to another account.', ErrorCode.PHONE_TAKEN);
    }
    const cooldownKey = `otp:cooldown:${input.phone}`;
    const set = await this.redis.client.set(cooldownKey, '1', 'EX', LIMITS.otpResendCooldownSeconds, 'NX');
    if (set !== 'OK') {
      const ttl = await this.redis.client.ttl(cooldownKey);
      throw AppException.tooMany(`Please wait ${Math.max(1, ttl)} seconds before requesting another OTP.`, ErrorCode.OTP_COOLDOWN, { retryAfterSeconds: ttl });
    }
    const hourly = await this.redis.incrWithTtl(`otp:hourly:${input.phone}`, 3600);
    if (hourly > OTP_HOURLY_LIMIT) {
      throw AppException.tooMany('Too many OTP requests for this number. Please try again in an hour.', ErrorCode.RATE_LIMITED);
    }
    const code = this.crypto.randomDigits(6);
    await this.prisma.otpCode.updateMany({ where: { phone: input.phone, purpose: input.purpose, consumedAt: null }, data: { consumedAt: new Date() } });
    await this.prisma.otpCode.create({
      data: {
        phone: input.phone,
        purpose: input.purpose,
        codeHash: this.crypto.hmac(`${input.phone}:${input.purpose}:${code}`),
        expiresAt: new Date(Date.now() + LIMITS.otpTtlSeconds * 1000),
      },
    });
    await this.sms.sendOtp(input.phone, code);
    return { expiresInSeconds: LIMITS.otpTtlSeconds, resendInSeconds: LIMITS.otpResendCooldownSeconds };
  }

  /** Validates (and on success consumes) an OTP. Wrong codes count towards the attempt limit. */
  private async consumeOtp(phone: string, purpose: 'LOGIN' | 'VERIFY_PHONE', code: string, consume: boolean): Promise<void> {
    const otp = await this.prisma.otpCode.findFirst({
      where: { phone, purpose, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!otp || otp.expiresAt <= new Date()) throw AppException.unprocessable('This OTP has expired. Please request a new one.', ErrorCode.OTP_EXPIRED);
    if (otp.attempts >= LIMITS.otpMaxAttempts) {
      throw AppException.unprocessable('Too many incorrect attempts. Please request a new OTP.', ErrorCode.OTP_EXPIRED);
    }
    const valid = this.crypto.safeEqual(otp.codeHash, this.crypto.hmac(`${phone}:${purpose}:${code}`));
    if (!valid) {
      await this.prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      throw AppException.unprocessable('Incorrect OTP. Please check and try again.', ErrorCode.INVALID_OTP);
    }
    if (consume) await this.prisma.otpCode.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
  }

  async verifyOtpLogin(input: OtpVerifyInput): Promise<IssuedSession> {
    const existing = await this.prisma.user.findUnique({ where: { phone: input.phone } });
    if (!existing && !input.name) {
      // validate the code without consuming it, then ask the client for a name
      await this.consumeOtp(input.phone, 'LOGIN', input.code, false);
      throw AppException.unprocessable('Tell us your name to create your RSHUB account.', ErrorCode.NAME_REQUIRED);
    }
    await this.consumeOtp(input.phone, 'LOGIN', input.code, true);
    if (existing) {
      if (existing.status !== 'ACTIVE') throw AppException.forbidden('This account is suspended. Contact RSHUB support for help.', ErrorCode.ACCOUNT_SUSPENDED);
      await this.prisma.user.update({
        where: { id: existing.id },
        data: { phoneVerifiedAt: existing.phoneVerifiedAt ?? new Date(), lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null },
      });
      return this.issue(existing.id);
    }
    const customerRole = await this.prisma.role.findUnique({ where: { key: 'CUSTOMER' }, select: { id: true } });
    const user = await this.prisma.user.create({
      data: {
        name: input.name!,
        phone: input.phone,
        phoneVerifiedAt: new Date(),
        lastLoginAt: new Date(),
        roles: customerRole ? { create: { roleId: customerRole.id } } : undefined,
      },
    });
    await this.audit.record({ action: 'auth.register_otp', entityType: 'User', entityId: user.id, actorId: user.id });
    return this.issue(user.id);
  }

  async verifyPhoneForUser(userId: string, phone: string, code: string): Promise<void> {
    await this.consumeOtp(phone, 'VERIFY_PHONE', code, true);
    const other = await this.prisma.user.findUnique({ where: { phone }, select: { id: true } });
    if (other && other.id !== userId) throw AppException.conflict('This mobile number is linked to another account.', ErrorCode.PHONE_TAKEN);
    await this.prisma.user.update({ where: { id: userId }, data: { phone, phoneVerifiedAt: new Date() } });
    await this.users.invalidate(userId);
  }

  // ── email verification & password reset ──────────────────────────────────
  async sendVerificationEmail(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.email || user.emailVerifiedAt) return;
    const sent = await this.redis.incrWithTtl(`verify-mail:${userId}`, 3600);
    if (sent > 5) throw AppException.tooMany('Too many verification emails requested. Please try again later.');
    const token = this.crypto.randomToken(32);
    await this.prisma.verificationToken.create({
      data: {
        userId,
        purpose: 'EMAIL_VERIFY',
        tokenHash: this.crypto.sha256(token),
        expiresAt: new Date(Date.now() + LIMITS.emailVerifyTtlHours * 3_600_000),
      },
    });
    const url = `${this.config.env.WEB_URL.replace(/\/$/, '')}/verify-email?token=${encodeURIComponent(token)}`;
    await this.mail.send(
      user.email,
      renderEmail({
        subject: 'Verify your email — RSHUB',
        heading: `Welcome to RSHUB, ${user.name.split(' ')[0]}!`,
        paragraphs: ['Please confirm your email address to secure your account and receive order updates.'],
        cta: { label: 'Verify email', url },
        footerNote: `This link expires in ${LIMITS.emailVerifyTtlHours} hours. If you didn't create an account, ignore this email.`,
      }),
    );
  }

  async verifyEmail(token: string): Promise<void> {
    const record = await this.prisma.verificationToken.findUnique({ where: { tokenHash: this.crypto.sha256(token) } });
    if (!record || record.purpose !== 'EMAIL_VERIFY' || record.usedAt || record.expiresAt <= new Date()) {
      throw AppException.badRequest('This verification link is invalid or has expired.', ErrorCode.INVALID_TOKEN);
    }
    await this.prisma.$transaction([
      this.prisma.verificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      this.prisma.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } }),
    ]);
    await this.users.invalidate(record.userId);
  }

  /** Always succeeds from the caller's perspective (no account enumeration). */
  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.status !== 'ACTIVE') return;
    const sent = await this.redis.incrWithTtl(`reset-mail:${user.id}`, 3600);
    if (sent > 5) return;
    const token = this.crypto.randomToken(32);
    await this.prisma.verificationToken.create({
      data: {
        userId: user.id,
        purpose: 'PASSWORD_RESET',
        tokenHash: this.crypto.sha256(token),
        expiresAt: new Date(Date.now() + LIMITS.passwordResetTtlMinutes * 60_000),
      },
    });
    const url = `${this.config.env.WEB_URL.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(token)}`;
    // Never let a mail failure (e.g. SMTP not configured → 503) surface: the response must be identical
    // for known and unknown emails, or the endpoint reveals which addresses have accounts.
    await this.mail
      .send(
        email,
        renderEmail({
          subject: 'Reset your RSHUB password',
          heading: 'Password reset requested',
          paragraphs: ['We received a request to reset your password. Click the button below to choose a new one.'],
          cta: { label: 'Reset password', url },
          footerNote: `This link expires in ${LIMITS.passwordResetTtlMinutes} minutes. If you didn't request this, you can safely ignore this email.`,
        }),
      )
      .catch((err: Error) => this.logger.warn(`password reset email failed: ${err.message}`));
  }

  async resetPassword(token: string, password: string): Promise<void> {
    const record = await this.prisma.verificationToken.findUnique({ where: { tokenHash: this.crypto.sha256(token) } });
    if (!record || record.purpose !== 'PASSWORD_RESET' || record.usedAt || record.expiresAt <= new Date()) {
      throw AppException.badRequest('This reset link is invalid or has expired. Please request a new one.', ErrorCode.INVALID_TOKEN);
    }
    await this.prisma.$transaction([
      this.prisma.verificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      this.prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash: await this.passwords.hash(password), failedLoginCount: 0, lockedUntil: null },
      }),
    ]);
    await this.sessions.revokeAll(record.userId);
    await this.audit.record({ action: 'auth.password_reset', entityType: 'User', entityId: record.userId, actorId: record.userId });
  }

  async changePassword(userId: string, sessionId: string, current: string, next: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.passwordHash && !(await this.passwords.verify(user.passwordHash, current))) {
      throw AppException.unprocessable('Your current password is incorrect.', ErrorCode.INVALID_CREDENTIALS);
    }
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await this.passwords.hash(next) } });
    await this.sessions.revokeAll(userId, sessionId);
    await this.audit.record({ action: 'auth.password_change', entityType: 'User', entityId: userId, actorId: userId });
  }
}
