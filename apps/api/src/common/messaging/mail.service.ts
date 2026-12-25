import { Injectable, Logger } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { AppConfig } from '../../config/app-config.js';
import { AppException } from '../errors/app-exception.js';
import type { EmailContent } from './email-template.js';

export interface SentMail extends EmailContent {
  to: string;
  at: Date;
}

/**
 * Transactional email over SMTP (any provider). Without SMTP_HOST:
 *  - development: the email is logged to the console (links included) so flows remain testable
 *  - test: captured in `outbox` for assertions
 *  - production: throws INTEGRATION_NOT_CONFIGURED (no silent drops)
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: Transporter | null;
  /** in-memory capture for tests (and dev without SMTP) */
  readonly outbox: SentMail[] = [];

  constructor(private readonly config: AppConfig) {
    const e = config.env;
    this.transport = e.SMTP_HOST && !config.isTest
      ? nodemailer.createTransport({
          host: e.SMTP_HOST,
          port: e.SMTP_PORT,
          secure: e.SMTP_SECURE,
          auth: e.SMTP_USER ? { user: e.SMTP_USER, pass: e.SMTP_PASS } : undefined,
        })
      : null;
  }

  get configured(): boolean {
    return !!this.transport;
  }

  async send(to: string, content: EmailContent): Promise<void> {
    if (this.transport) {
      await this.transport.sendMail({ from: this.config.env.MAIL_FROM, to, subject: content.subject, html: content.html, text: content.text });
      return;
    }
    if (this.config.isProd) throw AppException.notConfigured('Email (SMTP)');
    this.outbox.push({ ...content, to, at: new Date() });
    if (this.outbox.length > 200) this.outbox.shift();
    if (!this.config.isTest) this.logger.warn(`[DEV EMAIL → ${to}] ${content.subject}\n${content.text}`);
  }

  /** Fire-and-forget variant for non-critical notifications. */
  sendSafe(to: string, content: EmailContent): void {
    this.send(to, content).catch((err: Error) => this.logger.error(`Email to ${to} failed: ${err.message}`));
  }
}
