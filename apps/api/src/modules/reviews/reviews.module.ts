import { Module } from '@nestjs/common';
import { AdminReviewsController, ReviewsController } from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';

/**
 * Product reviews: public listing + summary, verified-buyer submissions, helpful votes and admin
 * moderation (ratings recomputed transactionally). Owner: platform-admin workstream.
 */
@Module({
  controllers: [ReviewsController, AdminReviewsController],
  providers: [ReviewsService],
})
export class ReviewsModule {}
