import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { zId } from '@rshub/shared';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators.js';
import { AdminSellersService } from './admin-sellers.service.js';
import {
  adminBankUpdateSchema,
  adminSellerListQuerySchema,
  documentReviewSchema,
  reasonSchema,
  revealSchema,
  type AdminBankUpdateInput,
  type AdminSellerListQuery,
  type DocumentReviewInput,
  type ReasonInput,
  type RevealInput,
} from './seller-schemas.js';

@ApiTags('admin-sellers')
@Controller('admin/sellers')
export class AdminSellersController {
  constructor(private readonly sellers: AdminSellersService) {}

  @Get()
  @RequirePermissions('sellers.read')
  list(@Query({ schema: adminSellerListQuerySchema }) q: AdminSellerListQuery) {
    return this.sellers.list(q);
  }

  @Get(':id')
  @RequirePermissions('sellers.read')
  detail(@Param('id', { schema: zId }) id: string) {
    return this.sellers.detail(id);
  }

  /** Short-lived (5 min) signed URL for a private KYC file. Every call is audit-logged. */
  @Get(':id/documents/:docId/url')
  @RequirePermissions('sellers.read')
  @Header('Cache-Control', 'private, no-store')
  documentUrl(@CurrentUser() admin: AuthUser, @Param('id', { schema: zId }) id: string, @Param('docId', { schema: zId }) docId: string) {
    return this.sellers.documentUrl(id, docId, admin.id);
  }

  @Post(':id/documents/:docId/review')
  @RequirePermissions('sellers.manage')
  @HttpCode(200)
  reviewDocument(
    @CurrentUser() admin: AuthUser,
    @Param('id', { schema: zId }) id: string,
    @Param('docId', { schema: zId }) docId: string,
    @Body({ schema: documentReviewSchema }) body: DocumentReviewInput,
  ) {
    return this.sellers.reviewDocument(id, docId, admin.id, body);
  }

  /** Decrypts PAN or bank account number for authorised KYC / finance review (audit-logged). */
  @Post(':id/reveal')
  @RequirePermissions('sellers.manage')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  reveal(@CurrentUser() admin: AuthUser, @Param('id', { schema: zId }) id: string, @Body({ schema: revealSchema }) body: RevealInput) {
    return this.sellers.reveal(id, admin.id, body);
  }

  @Post(':id/approve')
  @RequirePermissions('sellers.manage')
  @HttpCode(200)
  approve(@CurrentUser() admin: AuthUser, @Param('id', { schema: zId }) id: string) {
    return this.sellers.approve(id, admin.id);
  }

  @Post(':id/reject')
  @RequirePermissions('sellers.manage')
  @HttpCode(200)
  reject(@CurrentUser() admin: AuthUser, @Param('id', { schema: zId }) id: string, @Body({ schema: reasonSchema }) body: ReasonInput) {
    return this.sellers.reject(id, admin.id, body.reason);
  }

  @Post(':id/suspend')
  @RequirePermissions('sellers.manage')
  @HttpCode(200)
  suspend(@CurrentUser() admin: AuthUser, @Param('id', { schema: zId }) id: string, @Body({ schema: reasonSchema }) body: ReasonInput) {
    return this.sellers.suspend(id, admin.id, body.reason);
  }

  @Post(':id/reinstate')
  @RequirePermissions('sellers.manage')
  @HttpCode(200)
  reinstate(@CurrentUser() admin: AuthUser, @Param('id', { schema: zId }) id: string) {
    return this.sellers.reinstate(id, admin.id);
  }

  @Patch(':id/bank')
  @RequirePermissions('sellers.manage')
  updateBank(@CurrentUser() admin: AuthUser, @Param('id', { schema: zId }) id: string, @Body({ schema: adminBankUpdateSchema }) body: AdminBankUpdateInput) {
    return this.sellers.updateBank(id, admin.id, body);
  }
}
