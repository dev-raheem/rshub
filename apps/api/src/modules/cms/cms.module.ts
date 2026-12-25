import { Module } from '@nestjs/common';
import { CmsAdminController } from './cms-admin.controller.js';
import { CmsAdminService } from './cms-admin.service.js';
import { CmsCacheService } from './cms-cache.service.js';
import { CmsPublicController } from './cms-public.controller.js';
import { HomeService } from './home.service.js';
import { NewsletterController } from './newsletter.controller.js';
import { NewsletterService } from './newsletter.service.js';

/**
 * CMS: banners, homepage sections, public homepage composition (GET /home, cached 60 s) and the
 * newsletter. Owner: platform-admin workstream.
 */
@Module({
  controllers: [CmsPublicController, CmsAdminController, NewsletterController],
  providers: [CmsCacheService, CmsAdminService, HomeService, NewsletterService],
})
export class CmsModule {}
