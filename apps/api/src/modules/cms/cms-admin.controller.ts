import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { zId } from '@rshub/shared';
import { z } from 'zod';
import { RequirePermissions } from '../../common/auth/decorators.js';
import { CmsAdminService } from './cms-admin.service.js';
import {
  BANNER_PLACEMENTS,
  bannerCreateSchema,
  bannerUpdateSchema,
  type BannerCreateInput,
  type BannerUpdateInput,
  reorderSchema,
  sectionCreateSchema,
  sectionUpdateSchema,
  type SectionCreateInput,
  type SectionUpdateInput,
} from './cms-schemas.js';

const bannerListQuery = z.object({
  placement: z.enum(BANNER_PLACEMENTS).optional(),
  active: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});

@ApiTags('admin: cms')
@Controller('admin')
export class CmsAdminController {
  constructor(private readonly cms: CmsAdminService) {}

  // ── banners ─────────────────────────────────────────────────────────────
  @Get('banners')
  @RequirePermissions('cms.manage')
  listBanners(@Query({ schema: bannerListQuery }) q: z.infer<typeof bannerListQuery>) {
    return this.cms.listBanners(q);
  }

  @Post('banners/reorder')
  @HttpCode(200)
  @RequirePermissions('cms.manage')
  reorderBanners(@Body({ schema: reorderSchema }) body: z.infer<typeof reorderSchema>) {
    return this.cms.reorderBanners(body.ids);
  }

  @Get('banners/:id')
  @RequirePermissions('cms.manage')
  getBanner(@Param('id', { schema: zId }) id: string) {
    return this.cms.getBanner(id);
  }

  @Post('banners')
  @RequirePermissions('cms.manage')
  createBanner(@Body({ schema: bannerCreateSchema }) body: BannerCreateInput) {
    return this.cms.createBanner(body);
  }

  @Patch('banners/:id')
  @RequirePermissions('cms.manage')
  updateBanner(@Param('id', { schema: zId }) id: string, @Body({ schema: bannerUpdateSchema }) body: BannerUpdateInput) {
    return this.cms.updateBanner(id, body);
  }

  @Delete('banners/:id')
  @HttpCode(204)
  @RequirePermissions('cms.manage')
  async deleteBanner(@Param('id', { schema: zId }) id: string) {
    await this.cms.deleteBanner(id);
  }

  // ── homepage sections ───────────────────────────────────────────────────
  @Get('home-sections')
  @RequirePermissions('cms.manage')
  listSections() {
    return this.cms.listSections();
  }

  @Post('home-sections/reorder')
  @HttpCode(200)
  @RequirePermissions('cms.manage')
  reorderSections(@Body({ schema: reorderSchema }) body: z.infer<typeof reorderSchema>) {
    return this.cms.reorderSections(body.ids);
  }

  @Get('home-sections/:id')
  @RequirePermissions('cms.manage')
  getSection(@Param('id', { schema: zId }) id: string) {
    return this.cms.getSection(id);
  }

  @Post('home-sections')
  @RequirePermissions('cms.manage')
  createSection(@Body({ schema: sectionCreateSchema }) body: SectionCreateInput) {
    return this.cms.createSection(body);
  }

  @Patch('home-sections/:id')
  @RequirePermissions('cms.manage')
  updateSection(@Param('id', { schema: zId }) id: string, @Body({ schema: sectionUpdateSchema }) body: SectionUpdateInput) {
    return this.cms.updateSection(id, body);
  }

  @Delete('home-sections/:id')
  @HttpCode(204)
  @RequirePermissions('cms.manage')
  async deleteSection(@Param('id', { schema: zId }) id: string) {
    await this.cms.deleteSection(id);
  }
}
