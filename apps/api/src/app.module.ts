import { Module, type Type } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthGuard, CsrfGuard, PermissionsGuard } from './common/auth/guards.js';
import { CommonModule } from './common/common.module.js';
import { RedisService } from './common/redis/redis.service.js';
import { RedisThrottlerStorage } from './common/redis/throttler-storage.js';
import { AppConfig } from './config/app-config.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { FEATURE_MODULES } from './modules/feature-modules.js';
import { HealthModule } from './modules/health/health.module.js';
import { InventoryModule } from './modules/inventory/inventory.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { OrderStateModule } from './modules/order-state/order-state.module.js';
import { PricingModule } from './modules/pricing/pricing.module.js';
import { UploadsModule } from './modules/uploads/uploads.module.js';
import { UsersModule } from './modules/users/users.module.js';

// Scheduled jobs (payment expiry, payout eligibility…) do not run under test; tests call jobs directly.
const scheduling = process.env.NODE_ENV === 'test' ? [] : [ScheduleModule.forRoot()];

/**
 * Builds the root module. Production uses every feature module; e2e tests can pass a subset so a
 * workstream's tests only boot the modules they exercise (plus the always-on core modules).
 */
export function createAppModule(features: Type[] = FEATURE_MODULES): Type {
  @Module({
    imports: [
      CommonModule,
      ...scheduling,
      ThrottlerModule.forRootAsync({
        inject: [RedisService, AppConfig],
        useFactory: (redis: RedisService, config: AppConfig) => ({
          throttlers: [{ name: 'default', ttl: 60_000, limit: 300 }],
          storage: new RedisThrottlerStorage(redis),
          skipIf: () => config.isTest && !config.env.THROTTLE_IN_TEST,
        }),
      }),
      InventoryModule,
      PricingModule,
      NotificationsModule,
      OrderStateModule,
      HealthModule,
      AuthModule,
      UsersModule,
      UploadsModule,
      ...features,
    ],
    providers: [
      // Order matters: rate limit → authenticate → CSRF → authorise
      { provide: APP_GUARD, useClass: ThrottlerGuard },
      { provide: APP_GUARD, useExisting: AuthGuard },
      { provide: APP_GUARD, useExisting: CsrfGuard },
      { provide: APP_GUARD, useExisting: PermissionsGuard },
    ],
  })
  class RootModule {}
  return RootModule;
}

export const AppModule = createAppModule();
