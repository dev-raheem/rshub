import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { sellerProfileUpdateSchema, sellerRegisterSchema, zId, type SellerRegisterInput } from '@rshub/shared';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentSellerId, CurrentUser, RequireSeller } from '../../common/auth/decorators.js';
import { addDocumentSchema, sellerBankSchema, type AddDocumentInput, type SellerBankInput } from './seller-schemas.js';
import { SellerOnboardingService } from './seller-onboarding.service.js';

/**
 * Seller self-service onboarding. Every route except /seller/register works for unapproved sellers
 * (DRAFT, PENDING_REVIEW, REJECTED, SUSPENDED) so they can complete KYC.
 */
@ApiTags('seller-onboarding')
@Controller('seller')
export class SellerOnboardingController {
  constructor(private readonly onboarding: SellerOnboardingService) {}

  /** Any signed-in user can open one seller account. */
  @Post('register')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  register(@CurrentUser() user: AuthUser, @Body({ schema: sellerRegisterSchema }) body: SellerRegisterInput) {
    return this.onboarding.register(user.id, body);
  }

  @Get('me')
  @RequireSeller({ allowUnapproved: true })
  me(@CurrentSellerId() sellerId: string) {
    return this.onboarding.account(sellerId);
  }

  @Patch('profile')
  @RequireSeller({ allowUnapproved: true })
  updateProfile(
    @CurrentUser() user: AuthUser,
    @CurrentSellerId() sellerId: string,
    @Body({ schema: sellerProfileUpdateSchema }) body: z.infer<typeof sellerProfileUpdateSchema>,
  ) {
    return this.onboarding.updateProfile(sellerId, user.id, body);
  }

  @Patch('bank')
  @RequireSeller({ allowUnapproved: true })
  updateBank(@CurrentUser() user: AuthUser, @CurrentSellerId() sellerId: string, @Body({ schema: sellerBankSchema }) body: SellerBankInput) {
    return this.onboarding.updateBank(sellerId, user.id, body);
  }

  @Post('documents')
  @RequireSeller({ allowUnapproved: true })
  addDocument(@CurrentUser() user: AuthUser, @CurrentSellerId() sellerId: string, @Body({ schema: addDocumentSchema }) body: AddDocumentInput) {
    return this.onboarding.addDocument(sellerId, user.id, body);
  }

  @Delete('documents/:id')
  @RequireSeller({ allowUnapproved: true })
  @HttpCode(204)
  async deleteDocument(@CurrentUser() user: AuthUser, @CurrentSellerId() sellerId: string, @Param('id', { schema: zId }) id: string) {
    await this.onboarding.deleteDocument(sellerId, user.id, id);
  }

  @Post('submit')
  @RequireSeller({ allowUnapproved: true })
  @HttpCode(200)
  submit(@CurrentUser() user: AuthUser, @CurrentSellerId() sellerId: string) {
    return this.onboarding.submit(sellerId, user.id);
  }
}
