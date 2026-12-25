import { Module } from '@nestjs/common';
import { AdminSellersController } from './admin-sellers.controller.js';
import { AdminSellersService } from './admin-sellers.service.js';
import { SellerAnalyticsService } from './seller-analytics.service.js';
import { SellerDashboardController } from './seller-dashboard.controller.js';
import { SellerEventsService } from './seller-events.service.js';
import { SellerOnboardingController } from './seller-onboarding.controller.js';
import { SellerOnboardingService } from './seller-onboarding.service.js';

/** Seller onboarding/KYC, seller dashboard & analytics, and admin seller management. */
@Module({
  controllers: [SellerOnboardingController, SellerDashboardController, AdminSellersController],
  providers: [SellerOnboardingService, AdminSellersService, SellerAnalyticsService, SellerEventsService],
  exports: [SellerEventsService],
})
export class SellersModule {}
