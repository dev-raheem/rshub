import { Module } from '@nestjs/common';
import { SellerEventsService } from '../sellers/seller-events.service.js';
import { AdminPayoutsController } from './admin-payouts.controller.js';
import { PayoutEligibilityService } from './payout-eligibility.service.js';
import { PayoutsService } from './payouts.service.js';
import { SellerPayoutsController } from './seller-payouts.controller.js';

/** Seller payouts (maker-checker) and the payout-eligibility job (every 10 minutes). */
@Module({
  controllers: [AdminPayoutsController, SellerPayoutsController],
  // SellerEventsService is stateless; providing it here keeps PayoutsModule bootable on its own.
  providers: [PayoutsService, PayoutEligibilityService, SellerEventsService],
  exports: [PayoutsService, PayoutEligibilityService],
})
export class PayoutsModule {}
