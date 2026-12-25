import { Module } from '@nestjs/common';
import { AdminCommissionsController } from './admin-commissions.controller.js';
import { CommissionRulesService } from './commission-rules.service.js';
import { CommissionsService } from './commissions.service.js';
import { SellerCommissionsController } from './seller-commissions.controller.js';

/**
 * Commission rules (admin) and settlement reporting (admin + seller). Commission rows themselves are
 * created by the core CommissionSnapshotService (order-state) when orders are confirmed.
 */
@Module({
  controllers: [AdminCommissionsController, SellerCommissionsController],
  providers: [CommissionRulesService, CommissionsService],
  exports: [CommissionsService],
})
export class CommissionsModule {}
