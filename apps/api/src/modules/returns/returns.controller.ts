import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { returnRequestSchema, zId, type Paginated, type ReturnRequestInput, type ReturnRequestView } from '@rshub/shared';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentSellerId, CurrentUser, RequirePermissions, RequireSeller } from '../../common/auth/decorators.js';
import {
  adminReturnListQuerySchema,
  pickedUpReturnSchema,
  rejectReturnSchema,
  returnListQuerySchema,
  type AdminReturnListQuery,
  type ManagedReturnView,
  type ReturnListQuery,
} from './return-view.js';
import { ReturnsService, type ReturnActor } from './returns.service.js';

/** Customer returns (own items only; other users' requests are 404). */
@ApiTags('returns')
@Controller('returns')
export class ReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body({ schema: returnRequestSchema }) body: ReturnRequestInput): Promise<ReturnRequestView> {
    return this.returns.create(user, body);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query({ schema: returnListQuerySchema }) q: ReturnListQuery): Promise<Paginated<ReturnRequestView>> {
    return this.returns.listMine(user.id, q);
  }

  @Get(':id')
  view(@CurrentUser() user: AuthUser, @Param('id', { schema: zId }) id: string): Promise<ReturnRequestView> {
    return this.returns.customerView(user.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('id', { schema: zId }) id: string): Promise<ReturnRequestView> {
    return this.returns.cancelMine(user, id);
  }
}

/** Seller panel: returns for the caller's own items only. */
@ApiTags('seller: returns')
@Controller('seller/returns')
@RequireSeller()
export class SellerReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  private actor(user: AuthUser, sellerId: string): ReturnActor {
    return { kind: 'SELLER', userId: user.id, sellerId };
  }

  @Get()
  list(@CurrentSellerId() sellerId: string, @Query({ schema: returnListQuerySchema }) q: ReturnListQuery): Promise<Paginated<ManagedReturnView>> {
    return this.returns.listManaged(q, sellerId);
  }

  @Get(':id')
  view(@CurrentSellerId() sellerId: string, @Param('id', { schema: zId }) id: string): Promise<ManagedReturnView> {
    return this.returns.managedView(id, sellerId);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@CurrentUser() user: AuthUser, @CurrentSellerId() sellerId: string, @Param('id', { schema: zId }) id: string): Promise<ManagedReturnView> {
    return this.returns.approve(id, this.actor(user, sellerId));
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @CurrentUser() user: AuthUser,
    @CurrentSellerId() sellerId: string,
    @Param('id', { schema: zId }) id: string,
    @Body({ schema: rejectReturnSchema }) body: z.infer<typeof rejectReturnSchema>,
  ): Promise<ManagedReturnView> {
    return this.returns.reject(id, body.reason, this.actor(user, sellerId));
  }

  @Post(':id/picked-up')
  @HttpCode(200)
  pickedUp(
    @CurrentUser() user: AuthUser,
    @CurrentSellerId() sellerId: string,
    @Param('id', { schema: zId }) id: string,
    @Body({ schema: pickedUpReturnSchema }) body: z.infer<typeof pickedUpReturnSchema>,
  ): Promise<ManagedReturnView> {
    return this.returns.pickedUp(id, body.awb, this.actor(user, sellerId));
  }

  @Post(':id/receive')
  @HttpCode(200)
  receive(@CurrentUser() user: AuthUser, @CurrentSellerId() sellerId: string, @Param('id', { schema: zId }) id: string): Promise<ManagedReturnView> {
    return this.returns.receive(id, this.actor(user, sellerId));
  }
}

/** Admin panel: every return, with the same actions as overrides (returns.manage). */
@ApiTags('admin: returns')
@Controller('admin/returns')
export class AdminReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  private actor(user: AuthUser): ReturnActor {
    return { kind: 'ADMIN', userId: user.id };
  }

  @Get()
  @RequirePermissions('returns.manage')
  list(@Query({ schema: adminReturnListQuerySchema }) q: AdminReturnListQuery): Promise<Paginated<ManagedReturnView>> {
    return this.returns.listManaged(q);
  }

  @Get(':id')
  @RequirePermissions('returns.manage')
  view(@Param('id', { schema: zId }) id: string): Promise<ManagedReturnView> {
    return this.returns.managedView(id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermissions('returns.manage')
  approve(@CurrentUser() user: AuthUser, @Param('id', { schema: zId }) id: string): Promise<ManagedReturnView> {
    return this.returns.approve(id, this.actor(user));
  }

  @Post(':id/reject')
  @HttpCode(200)
  @RequirePermissions('returns.manage')
  reject(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: zId }) id: string,
    @Body({ schema: rejectReturnSchema }) body: z.infer<typeof rejectReturnSchema>,
  ): Promise<ManagedReturnView> {
    return this.returns.reject(id, body.reason, this.actor(user));
  }

  @Post(':id/picked-up')
  @HttpCode(200)
  @RequirePermissions('returns.manage')
  pickedUp(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: zId }) id: string,
    @Body({ schema: pickedUpReturnSchema }) body: z.infer<typeof pickedUpReturnSchema>,
  ): Promise<ManagedReturnView> {
    return this.returns.pickedUp(id, body.awb, this.actor(user));
  }

  @Post(':id/receive')
  @HttpCode(200)
  @RequirePermissions('returns.manage')
  receive(@CurrentUser() user: AuthUser, @Param('id', { schema: zId }) id: string): Promise<ManagedReturnView> {
    return this.returns.receive(id, this.actor(user));
  }
}
