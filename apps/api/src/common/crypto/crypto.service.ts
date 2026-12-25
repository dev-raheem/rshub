import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AppConfig } from '../../config/app-config.js';

/**
 * Field-level encryption (AES-256-GCM) for sensitive data at rest (PAN, bank account numbers),
 * token generation and hashing. Ciphertext format: "v1.<iv>.<tag>.<data>" (base64url parts).
 */
@Injectable()
export class CryptoService {
  private readonly key: Buffer;
  private readonly secret: string;

  constructor(config: AppConfig) {
    this.key = Buffer.from(config.env.DATA_ENCRYPTION_KEY, 'base64');
    this.secret = config.env.APP_SECRET;
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return ['v1', iv.toString('base64url'), tag.toString('base64url'), data.toString('base64url')].join('.');
  }

  decrypt(payload: string): string {
    const [version, iv, tag, data] = payload.split('.');
    if (version !== 'v1' || !iv || !tag || !data) throw new Error('Unsupported ciphertext format');
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
  }

  /** URL-safe random token (default 32 bytes = 256 bits). */
  randomToken(bytes = 32): string {
    return randomBytes(bytes).toString('base64url');
  }

  /** Uniform random numeric code, e.g. 6-digit OTP. */
  randomDigits(length = 6): string {
    let out = '';
    for (let i = 0; i < length; i++) out += String(randomInt(0, 10));
    return out;
  }

  sha256(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  /** Keyed hash with APP_SECRET — for OTP codes and other short secrets. */
  hmac(value: string, key: string = this.secret): string {
    return createHmac('sha256', key).update(value).digest('hex');
  }

  /** Constant-time string comparison. */
  safeEqual(a: string, b: string): boolean {
    const ab = Buffer.from(a);
    const bb = Buffer.from(b);
    if (ab.length !== bb.length) return false;
    return timingSafeEqual(ab, bb);
  }
}
