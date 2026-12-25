import { Module } from '@nestjs/common';
import {
  AdminCouponsController,
  CouponsPublicController,
  SellerCouponsController,
} from './coupons.controller.js';
import { CouponsService } from './coupons.service.js';

/** Coupon management (admin + seller-funded) and the public offers list. Redemption lives in orders. */
@Module({
  controllers: [CouponsPublicController, AdminCouponsController, SellerCouponsController],
  providers: [CouponsService],
  exports: [CouponsService],
})
export class CouponsModule {}
