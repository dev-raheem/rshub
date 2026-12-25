import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { CryptoService } from '../../../common/crypto/crypto.service.js';
import { AppException } from '../../../common/errors/app-exception.js';
import { AppConfig } from '../../../config/app-config.js';

/**
 * Authenticates Shiprocket webhooks by the `x-api-key` header (the token configured in the Shiprocket
 * panel = SHIPROCKET_WEBHOOK_TOKEN). Runs before body validation; rejects everything when unset.
 */
@Injectable()
export class ShiprocketWebhookGuard implements CanActivate {
  constructor(
    private readonly config: AppConfig,
    private readonly crypto: CryptoService,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request>();
    const expected = this.config.env.SHIPROCKET_WEBHOOK_TOKEN;
    const given = req.header('x-api-key') ?? '';
    // compare fixed-length digests so neither content nor length leaks through timing
    if (!expected || !given || !this.crypto.safeEqual(this.crypto.sha256(given), this.crypto.sha256(expected))) {
      throw AppException.unauthenticated('Invalid webhook credentials.');
    }
    return true;
  }
}
