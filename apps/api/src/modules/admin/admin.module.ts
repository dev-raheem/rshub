import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller.js';
import { AnalyticsService } from './analytics.service.js';
import { AuditLogsController } from './audit-logs.controller.js';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';
import { SettingsController } from './settings.controller.js';
import { StaffController } from './staff.controller.js';
import { StaffService } from './staff.service.js';

/**
 * Super-admin platform: analytics, customers & DPDP data requests, staff/roles (RBAC), audit log,
 * platform settings and integration status. Owner: platform-admin workstream.
 */
@Module({
  controllers: [AnalyticsController, CustomersController, StaffController, AuditLogsController, SettingsController],
  providers: [AnalyticsService, CustomersService, StaffService],
})
export class AdminModule {}
