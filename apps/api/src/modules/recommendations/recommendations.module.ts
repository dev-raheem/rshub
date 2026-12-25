import { Module } from '@nestjs/common';
import { RecommendationsController } from './recommendations.controller.js';
import { RecommendationsService } from './recommendations.service.js';

/**
 * Rule-based product recommendations (no LLM): personalised "for you", similar products and
 * frequently bought together. Uses only global core services (Prisma, Redis, Settings).
 */
@Module({
  controllers: [RecommendationsController],
  providers: [RecommendationsService],
  exports: [RecommendationsService],
})
export class RecommendationsModule {}
