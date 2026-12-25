import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../../config/app-config.js';
import { AppException } from '../errors/app-exception.js';

/**
 * OTP delivery over MSG91 (Indian SMS gateway; requires a TRAI DLT-approved template).
 * Without MSG91 credentials: dev logs the code, tests capture it in `outbox`, production refuses.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);
  readonly outbox: { phone: string; code: string; at: Date }[] = [];

  constructor(private readonly config: AppConfig) {}

  get configured(): boolean {
    return this.config.integrations.msg91 && !this.config.isTest;
  }

  /** @param phone E.164 (+91XXXXXXXXXX) */
  async sendOtp(phone: string, code: string): Promise<void> {
    if (!this.configured) {
      if (this.config.isProd) throw AppException.notConfigured('SMS (MSG91)');
      this.outbox.push({ phone, code, at: new Date() });
      if (this.outbox.length > 200) this.outbox.shift();
      if (!this.config.isTest) this.logger.warn(`[DEV OTP → ${phone}] ${code}`);
      return;
    }
    const e = this.config.env;
    const url = new URL('https://control.msg91.com/api/v5/otp');
    url.searchParams.set('template_id', e.MSG91_OTP_TEMPLATE_ID);
    url.searchParams.set('mobile', phone.replace(/^\+/, ''));
    url.searchParams.set('otp', code);
    if (e.MSG91_SENDER_ID) url.searchParams.set('sender', e.MSG91_SENDER_ID);
    const res = await fetch(url, {
      method: 'POST',
      headers: { authkey: e.MSG91_AUTH_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as { type?: string; message?: string };
    if (!res.ok || body.type === 'error') {
      this.logger.error(`MSG91 OTP send failed (${res.status}): ${body.message ?? 'unknown error'}`);
      throw AppException.unavailable('We could not send the OTP right now. Please try again in a moment.');
    }
  }
}
