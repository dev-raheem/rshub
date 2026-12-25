import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { reviewSchema, zId, type ReviewInput } from '@rshub/shared';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, Public, RequirePermissions } from '../../common/auth/decorators.js';
import { pageQuerySchema, type PageQuery } from '../../common/http/pagination.js';
import { ReviewsService } from './reviews.service.js';
import {
  adminReviewsQuerySchema,
  type AdminReviewsQuery,
  productReviewsQuerySchema,
  type ProductReviewsQuery,
  rejectReviewSchema,
  reviewUpdateSchema,
  type ReviewUpdateInput,
} from './reviews.schemas.js';

@ApiTags('reviews')
@Controller()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  /** APPROVED reviews of a visible product + rating summary. */
  @Public()
  @Get('products/:productId/reviews')
  list(@Param('productId', { schema: zId }) productId: string, @Query({ schema: productReviewsQuerySchema }) q: ProductReviewsQuery) {
    return this.reviews.listForProduct(productId, q);
  }

  @Post('products/:productId/reviews')
  create(
    @CurrentUser() user: AuthUser,
    @Param('productId', { schema: zId }) productId: string,
    @Body({ schema: reviewSchema }) body: ReviewInput,
  ) {
    return this.reviews.create(user, productId, body);
  }

  @Patch('reviews/:id')
  update(@CurrentUser() user: AuthUser, @Param('id', { schema: zId }) id: string, @Body({ schema: reviewUpdateSchema }) body: ReviewUpdateInput) {
    return this.reviews.update(user, id, body);
  }

  @Delete('reviews/:id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', { schema: zId }) id: string) {
    await this.reviews.remove(user, id);
  }

  @Post('reviews/:id/helpful')
  @HttpCode(200)
  helpful(@CurrentUser() user: AuthUser, @Param('id', { schema: zId }) id: string) {
    return this.reviews.markHelpful(user, id);
  }

  @Get('me/reviews')
  mine(@CurrentUser() user: AuthUser, @Query({ schema: pageQuerySchema }) q: PageQuery) {
    return this.reviews.mine(user, q);
  }
}

@ApiTags('admin: reviews')
@Controller('admin/reviews')
export class AdminReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  @RequirePermissions('reviews.moderate')
  list(@Query({ schema: adminReviewsQuerySchema }) q: AdminReviewsQuery) {
    return this.reviews.adminList(q);
  }

  @Get(':id')
  @RequirePermissions('reviews.moderate')
  get(@Param('id', { schema: zId }) id: string) {
    return this.reviews.adminGet(id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermissions('reviews.moderate')
  approve(@CurrentUser() actor: AuthUser, @Param('id', { schema: zId }) id: string) {
    return this.reviews.approve(actor, id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @RequirePermissions('reviews.moderate')
  reject(@CurrentUser() actor: AuthUser, @Param('id', { schema: zId }) id: string, @Body({ schema: rejectReviewSchema }) body: { reason: string }) {
    return this.reviews.reject(actor, id, body.reason);
  }
}
