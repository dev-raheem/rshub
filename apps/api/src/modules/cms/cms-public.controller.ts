import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Banner, HomePage } from '@rshub/shared';
import { z } from 'zod';
import { Public } from '../../common/auth/decorators.js';
import { BANNER_PLACEMENTS } from './cms-schemas.js';
import { HomeService } from './home.service.js';

const bannerQuery = z.object({ placement: z.enum(BANNER_PLACEMENTS).default('HOME_HERO') });

@ApiTags('cms')
@Controller()
export class CmsPublicController {
  constructor(private readonly home: HomeService) {}

  /** Homepage composition (cached 60 s; invalidated on every CMS change). */
  @Public()
  @Get('home')
  getHome(): Promise<HomePage> {
    return this.home.home();
  }

  /** Live banners (active and inside their schedule) for a placement, in position order. */
  @Public()
  @Get('banners')
  banners(@Query({ schema: bannerQuery }) q: z.infer<typeof bannerQuery>): Promise<Banner[]> {
    return this.home.banners(q.placement);
  }
}
