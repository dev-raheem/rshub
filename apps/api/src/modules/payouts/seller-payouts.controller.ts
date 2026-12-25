import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { zId } from '@rshub/shared';
import { CurrentSellerId, RequireSeller } from '../../common/auth/decorators.js';
import { sellerPayoutListQuerySchema, type SellerPayoutListQuery } from './payout-schemas.js';
import { PayoutsService } from './payouts.service.js';

@ApiTags('seller-finance')
@Controller('seller/payouts')
@RequireSeller()
export class SellerPayoutsController {
  constructor(private readonly payouts: PayoutsService) {}

  @Get()
  list(@CurrentSellerId() sellerId: string, @Query({ schema: sellerPayoutListQuerySchema }) q: SellerPayoutListQuery) {
    return this.payouts.sellerList(sellerId, q);
  }

  @Get(':id')
  detail(@CurrentSellerId() sellerId: string, @Param('id', { schema: zId }) id: string) {
    return this.payouts.sellerDetail(sellerId, id);
  }
}
