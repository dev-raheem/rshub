import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { zId } from '@rshub/shared';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { OptionalUser, Public } from '../../common/auth/decorators.js';
import type { RecommendationList } from './recommendations.dto.js';
import { RecommendationsService } from './recommendations.service.js';

const limitQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(24).default(12) });
type LimitQuery = z.infer<typeof limitQuerySchema>;

@ApiTags('recommendations')
@Controller('recommendations')
export class RecommendationsController {
  constructor(private readonly recommendations: RecommendationsService) {}

  /** Personalised for signed-in users with personalisation on; popular/top-rated otherwise. */
  @Public()
  @Get('for-you')
  forYou(@OptionalUser() user: AuthUser | null, @Query({ schema: limitQuerySchema }) q: LimitQuery): Promise<RecommendationList> {
    return this.recommendations.forYou(user, q.limit);
  }

  @Public()
  @Get('similar/:productId')
  similar(@Param('productId', { schema: zId }) productId: string, @Query({ schema: limitQuerySchema }) q: LimitQuery): Promise<RecommendationList> {
    return this.recommendations.similar(productId, q.limit);
  }

  @Public()
  @Get('bought-together/:productId')
  boughtTogether(@Param('productId', { schema: zId }) productId: string, @Query({ schema: limitQuerySchema }) q: LimitQuery): Promise<RecommendationList> {
    return this.recommendations.boughtTogether(productId, q.limit);
  }
}
