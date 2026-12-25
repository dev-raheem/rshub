import { Global, Module } from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';
import { AuditService } from './audit/audit.service.js';
import { AuthGuard, CsrfGuard, PermissionsGuard } from './auth/guards.js';
import { SessionService } from './auth/session.service.js';
import { UserContextService } from './auth/user-context.service.js';
import { CryptoService } from './crypto/crypto.service.js';
import { DomainEvents } from './events/domain-events.js';
import { MailService } from './messaging/mail.service.js';
import { PushService } from './messaging/push.service.js';
import { SmsService } from './messaging/sms.service.js';
import { PrismaService } from './prisma/prisma.service.js';
import { RedisService } from './redis/redis.service.js';
import { SettingsService } from './settings/settings.service.js';
import { StorageService } from './storage/storage.service.js';

const providers = [
  { provide: AppConfig, useFactory: () => new AppConfig() },
  PrismaService,
  RedisService,
  CryptoService,
  DomainEvents,
  AuditService,
  SettingsService,
  StorageService,
  MailService,
  SmsService,
  PushService,
  SessionService,
  UserContextService,
  AuthGuard,
  CsrfGuard,
  PermissionsGuard,
];

/** Global infrastructure available to every feature module without importing. */
@Global()
@Module({ providers, exports: providers })
export class CommonModule {}
