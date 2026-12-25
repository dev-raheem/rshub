import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { zId, type CouponUpsertInput, type Paginated } from '@rshub/shared';
import type { AuthUser } from '../../common/auth/auth-context.js';
import {
  CurrentSellerId,
  CurrentUser,
  Public,
  RequirePermissions,
  RequireSeller,
} from '../../common/auth/decorators.js';
import type {
  AdminCouponDetail,
  AvailableCoupon,
  CouponView,
  SellerCouponDetail,
} from './coupon-dto.js';
import {
  adminCouponListSchema,
  couponCreateSchema,
  couponPatchSchema,
  sellerCouponListSchema,
  type AdminCouponListQuery,
  type CouponPatchInput,
  type SellerCouponListQuery,
} from './coupons.schemas.js';
import { CouponsService } from './coupons.service.js';

/** Public offers widget. */
@ApiTags('coupons')
@Controller('coupons')
export class CouponsPublicController {
  constructor(private readonly coupons: CouponsService) {}

  @Public()
  @Get('available')
  available(): Promise<AvailableCoupon[]> {
    return this.coupons.available();
  }
}

/** Admin panel: every coupon (platform and seller-funded). */
@ApiTags('admin-coupons')
@Controller('admin/coupons')
export class AdminCouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Get()
  @RequirePermissions('coupons.manage')
  list(
    @Query({ schema: adminCouponListSchema }) q: AdminCouponListQuery,
  ): Promise<Paginated<CouponView>> {
    return this.coupons.list(q, {});
  }

  @Get(':id')
  @RequirePermissions('coupons.manage')
  detail(@Param('id', { schema: zId }) id: string): Promise<AdminCouponDetail> {
    return this.coupons.adminDetail(id);
  }

  @Post()
  @RequirePermissions('coupons.manage')
  create(
    @CurrentUser() admin: AuthUser,
    @Body({ schema: couponCreateSchema }) body: CouponUpsertInput,
  ): Promise<CouponView> {
    return this.coupons.create(body, { actorId: admin.id });
  }

  @Patch(':id')
  @RequirePermissions('coupons.manage')
  update(
    @CurrentUser() admin: AuthUser,
    @Param('id', { schema: zId }) id: string,
    @Body({ schema: couponPatchSchema }) body: CouponPatchInput,
  ): Promise<CouponView> {
    return this.coupons.update(id, body, { actorId: admin.id });
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @RequirePermissions('coupons.manage')
  deactivate(
    @CurrentUser() admin: AuthUser,
    @Param('id', { schema: zId }) id: string,
  ): Promise<CouponView> {
    return this.coupons.deactivate(id, { actorId: admin.id });
  }
}

/** Seller panel: seller-funded coupons, always scoped to the caller's seller account. */
@ApiTags('seller-coupons')
@RequireSeller()
@Controller('seller/coupons')
export class SellerCouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Get()
  list(
    @CurrentSellerId() sellerId: string,
    @Query({ schema: sellerCouponListSchema }) q: SellerCouponListQuery,
  ): Promise<Paginated<CouponView>> {
    return this.coupons.list(q, { sellerId });
  }

  @Get(':id')
  detail(
    @CurrentSellerId() sellerId: string,
    @Param('id', { schema: zId }) id: string,
  ): Promise<SellerCouponDetail> {
    return this.coupons.sellerDetail(id, sellerId);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @CurrentSellerId() sellerId: string,
    @Body({ schema: couponCreateSchema }) body: CouponUpsertInput,
  ): Promise<CouponView> {
    return this.coupons.create(body, { actorId: user.id, sellerId });
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @CurrentSellerId() sellerId: string,
    @Param('id', { schema: zId }) id: string,
    @Body({ schema: couponPatchSchema }) body: CouponPatchInput,
  ): Promise<CouponView> {
    return this.coupons.update(id, body, { actorId: user.id, sellerId });
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  deactivate(
    @CurrentUser() user: AuthUser,
    @CurrentSellerId() sellerId: string,
    @Param('id', { schema: zId }) id: string,
  ): Promise<CouponView> {
    return this.coupons.deactivate(id, { actorId: user.id, sellerId });
  }
}
