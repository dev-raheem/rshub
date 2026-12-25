import { Injectable } from '@nestjs/common';
import type { HomeSectionType } from '@rshub/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import type { Banner as BannerRow, HomepageSection } from '../../generated/prisma/client.js';
import { CmsCacheService } from './cms-cache.service.js';
import {
  type BannerCreateInput,
  type BannerPlacement,
  type BannerUpdateInput,
  isLive,
  parseSectionConfig,
  type SectionConfig,
  type SectionCreateInput,
  type SectionUpdateInput,
} from './cms-schemas.js';

export const CmsErrorCode = { INVALID_REFERENCE: 'INVALID_REFERENCE' } as const;

export interface AdminBannerView {
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string;
  mobileImageUrl: string | null;
  linkUrl: string | null;
  ctaLabel: string | null;
  bgColor: string | null;
  placement: BannerPlacement;
  position: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  /** active and inside its schedule right now */
  live: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminHomeSectionView {
  id: string;
  type: HomeSectionType;
  title: string;
  subtitle: string | null;
  position: number;
  isActive: boolean;
  config: SectionConfig;
  startsAt: string | null;
  endsAt: string | null;
  live: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Admin CRUD for banners and homepage sections. Every mutation is audit-logged and clears the CMS cache. */
@Injectable()
export class CmsAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cache: CmsCacheService,
  ) {}

  // ── banners ─────────────────────────────────────────────────────────────
  async listBanners(q: { placement?: BannerPlacement; active?: boolean }): Promise<AdminBannerView[]> {
    const rows = await this.prisma.banner.findMany({
      where: { ...(q.placement ? { placement: q.placement } : {}), ...(q.active !== undefined ? { isActive: q.active } : {}) },
      orderBy: [{ placement: 'asc' }, { position: 'asc' }, { createdAt: 'asc' }],
    });
    const now = new Date();
    return rows.map((r) => toBannerView(r, now));
  }

  async getBanner(id: string): Promise<AdminBannerView> {
    const row = await this.prisma.banner.findUnique({ where: { id } });
    if (!row) throw AppException.notFound('Banner');
    return toBannerView(row, new Date());
  }

  async createBanner(input: BannerCreateInput): Promise<AdminBannerView> {
    const row = await this.prisma.$transaction(async (tx) => {
      const position =
        input.position ??
        ((await tx.banner.aggregate({ where: { placement: input.placement }, _max: { position: true } }))._max.position ?? -1) + 1;
      const created = await tx.banner.create({
        data: {
          title: input.title,
          subtitle: input.subtitle ?? null,
          imageUrl: input.imageUrl,
          mobileImageUrl: input.mobileImageUrl ?? null,
          linkUrl: input.linkUrl ?? null,
          ctaLabel: input.ctaLabel ?? null,
          bgColor: input.bgColor ?? null,
          placement: input.placement,
          position,
          startsAt: input.startsAt ?? null,
          endsAt: input.endsAt ?? null,
          isActive: input.isActive,
        },
      });
      await this.audit.record({ action: 'banner.create', entityType: 'Banner', entityId: created.id, after: created }, tx);
      return created;
    });
    await this.cache.invalidate();
    return toBannerView(row, new Date());
  }

  async updateBanner(id: string, input: BannerUpdateInput): Promise<AdminBannerView> {
    const row = await this.prisma.$transaction(async (tx) => {
      const before = await tx.banner.findUnique({ where: { id } });
      if (!before) throw AppException.notFound('Banner');
      assertSchedule(input.startsAt !== undefined ? input.startsAt : before.startsAt, input.endsAt !== undefined ? input.endsAt : before.endsAt);
      const updated = await tx.banner.update({ where: { id }, data: input });
      await this.audit.record({ action: 'banner.update', entityType: 'Banner', entityId: id, before, after: updated }, tx);
      return updated;
    });
    await this.cache.invalidate();
    return toBannerView(row, new Date());
  }

  async deleteBanner(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.banner.findUnique({ where: { id } });
      if (!before) throw AppException.notFound('Banner');
      await tx.banner.delete({ where: { id } });
      await this.audit.record({ action: 'banner.delete', entityType: 'Banner', entityId: id, before }, tx);
    });
    await this.cache.invalidate();
  }

  /** Sets position = index for each id (positions are compared within a placement). */
  async reorderBanners(ids: string[]): Promise<AdminBannerView[]> {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.banner.findMany({ where: { id: { in: ids } }, select: { id: true } });
      const missing = ids.filter((id) => !found.some((f) => f.id === id));
      if (missing.length) throw new AppException(404, ErrorCode.NOT_FOUND, 'Banner not found.', { missing });
      // listed ids first (in the given order), every other banner keeps its relative order after them
      const rest = await tx.banner.findMany({ where: { id: { notIn: ids } }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], select: { id: true } });
      for (const [position, id] of [...ids, ...rest.map((r) => r.id)].entries()) await tx.banner.update({ where: { id }, data: { position } });
      await this.audit.record({ action: 'banner.reorder', entityType: 'Banner', after: { ids } }, tx);
    });
    await this.cache.invalidate();
    const rows = await this.prisma.banner.findMany({ where: { id: { in: ids } }, orderBy: [{ position: 'asc' }] });
    const now = new Date();
    return rows.map((r) => toBannerView(r, now));
  }

  // ── homepage sections ───────────────────────────────────────────────────
  async listSections(): Promise<AdminHomeSectionView[]> {
    const rows = await this.prisma.homepageSection.findMany({ orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] });
    const now = new Date();
    return rows.map((r) => toSectionView(r, now));
  }

  async getSection(id: string): Promise<AdminHomeSectionView> {
    const row = await this.prisma.homepageSection.findUnique({ where: { id } });
    if (!row) throw AppException.notFound('Homepage section');
    return toSectionView(row, new Date());
  }

  async createSection(input: SectionCreateInput): Promise<AdminHomeSectionView> {
    const config = await this.validateConfig(input.type, input.config ?? {});
    const row = await this.prisma.$transaction(async (tx) => {
      const position = input.position ?? ((await tx.homepageSection.aggregate({ _max: { position: true } }))._max.position ?? -1) + 1;
      const created = await tx.homepageSection.create({
        data: {
          type: input.type,
          title: input.title,
          subtitle: input.subtitle ?? null,
          position,
          isActive: input.isActive,
          config: config as never,
          startsAt: input.startsAt ?? null,
          endsAt: input.endsAt ?? null,
        },
      });
      await this.audit.record({ action: 'home_section.create', entityType: 'HomepageSection', entityId: created.id, after: created }, tx);
      return created;
    });
    await this.cache.invalidate();
    return toSectionView(row, new Date());
  }

  async updateSection(id: string, input: SectionUpdateInput): Promise<AdminHomeSectionView> {
    const existing = await this.prisma.homepageSection.findUnique({ where: { id } });
    if (!existing) throw AppException.notFound('Homepage section');
    const config = input.config !== undefined ? await this.validateConfig(existing.type, input.config) : undefined;
    const row = await this.prisma.$transaction(async (tx) => {
      const before = await tx.homepageSection.findUnique({ where: { id } });
      if (!before) throw AppException.notFound('Homepage section');
      assertSchedule(input.startsAt !== undefined ? input.startsAt : before.startsAt, input.endsAt !== undefined ? input.endsAt : before.endsAt);
      const { config: _ignored, ...rest } = input;
      const updated = await tx.homepageSection.update({
        where: { id },
        data: { ...rest, ...(config !== undefined ? { config: config as never } : {}) },
      });
      await this.audit.record({ action: 'home_section.update', entityType: 'HomepageSection', entityId: id, before, after: updated }, tx);
      return updated;
    });
    await this.cache.invalidate();
    return toSectionView(row, new Date());
  }

  async deleteSection(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.homepageSection.findUnique({ where: { id } });
      if (!before) throw AppException.notFound('Homepage section');
      await tx.homepageSection.delete({ where: { id } });
      await this.audit.record({ action: 'home_section.delete', entityType: 'HomepageSection', entityId: id, before }, tx);
    });
    await this.cache.invalidate();
  }

  async reorderSections(ids: string[]): Promise<AdminHomeSectionView[]> {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.homepageSection.findMany({ where: { id: { in: ids } }, select: { id: true } });
      const missing = ids.filter((id) => !found.some((f) => f.id === id));
      if (missing.length) throw new AppException(404, ErrorCode.NOT_FOUND, 'Homepage section not found.', { missing });
      // listed ids first (in the given order), every other section keeps its relative order after them
      const rest = await tx.homepageSection.findMany({ where: { id: { notIn: ids } }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], select: { id: true } });
      for (const [position, id] of [...ids, ...rest.map((r) => r.id)].entries()) await tx.homepageSection.update({ where: { id }, data: { position } });
      await this.audit.record({ action: 'home_section.reorder', entityType: 'HomepageSection', after: { ids } }, tx);
    });
    await this.cache.invalidate();
    return this.listSections();
  }

  /** Validate config shape for the type, then check that referenced records exist. */
  private async validateConfig(type: HomeSectionType, raw: unknown): Promise<SectionConfig> {
    const parsed = parseSectionConfig(type, raw);
    if (!parsed.ok) {
      const first = parsed.issues[0];
      throw AppException.badRequest(first ? `${first.path}: ${first.message}` : 'Invalid config', ErrorCode.VALIDATION_FAILED, parsed.issues);
    }
    const c = parsed.config;
    const missing: { field: string; ids: string[] }[] = [];
    if (c.productIds) {
      const found = await this.prisma.product.findMany({ where: { id: { in: c.productIds }, deletedAt: null }, select: { id: true } });
      const ids = c.productIds.filter((id) => !found.some((f) => f.id === id));
      if (ids.length) missing.push({ field: 'config.productIds', ids });
    }
    if (c.categoryIds) {
      const found = await this.prisma.category.findMany({ where: { id: { in: c.categoryIds } }, select: { id: true } });
      const ids = c.categoryIds.filter((id) => !found.some((f) => f.id === id));
      if (ids.length) missing.push({ field: 'config.categoryIds', ids });
    }
    if (c.brandIds) {
      const found = await this.prisma.brand.findMany({ where: { id: { in: c.brandIds } }, select: { id: true } });
      const ids = c.brandIds.filter((id) => !found.some((f) => f.id === id));
      if (ids.length) missing.push({ field: 'config.brandIds', ids });
    }
    if (c.categorySlug) {
      const found = await this.prisma.category.findUnique({ where: { slug: c.categorySlug }, select: { id: true } });
      if (!found) missing.push({ field: 'config.categorySlug', ids: [c.categorySlug] });
    }
    if (missing.length) {
      throw AppException.badRequest(`${missing[0]!.field}: not found (${missing[0]!.ids.join(', ')})`, CmsErrorCode.INVALID_REFERENCE, missing);
    }
    return c;
  }
}

function assertSchedule(startsAt: Date | null | undefined, endsAt: Date | null | undefined): void {
  if (startsAt && endsAt && endsAt <= startsAt) {
    throw AppException.badRequest('endsAt: End time must be after the start time', ErrorCode.VALIDATION_FAILED, [
      { path: 'endsAt', message: 'End time must be after the start time' },
    ]);
  }
}

function toBannerView(r: BannerRow, now: Date): AdminBannerView {
  return {
    id: r.id,
    title: r.title,
    subtitle: r.subtitle,
    imageUrl: r.imageUrl,
    mobileImageUrl: r.mobileImageUrl,
    linkUrl: r.linkUrl,
    ctaLabel: r.ctaLabel,
    bgColor: r.bgColor,
    placement: r.placement,
    position: r.position,
    startsAt: r.startsAt?.toISOString() ?? null,
    endsAt: r.endsAt?.toISOString() ?? null,
    isActive: r.isActive,
    live: isLive(r, now),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function toSectionView(r: HomepageSection, now: Date): AdminHomeSectionView {
  return {
    id: r.id,
    type: r.type,
    title: r.title,
    subtitle: r.subtitle,
    position: r.position,
    isActive: r.isActive,
    config: (r.config ?? {}) as SectionConfig,
    startsAt: r.startsAt?.toISOString() ?? null,
    endsAt: r.endsAt?.toISOString() ?? null,
    live: isLive(r, now),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}
