import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { AdminReturnsController, ReturnsController, SellerReturnsController } from './returns.controller.js';
import { ReturnsService } from './returns.service.js';

/** Returns: customer /returns, seller /seller/returns, admin /admin/returns. Refunds via PaymentsModule. */
@Module({
  imports: [PaymentsModule],
  controllers: [ReturnsController, SellerReturnsController, AdminReturnsController],
  providers: [ReturnsService],
})
export class ReturnsModule {}
