import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  addressSchema,
  privacySettingsSchema,
  updateProfileSchema,
  type Address,
  type AddressInput,
} from '@rshub/shared';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser } from '../../common/auth/decorators.js';
import { UserContextService } from '../../common/auth/user-context.service.js';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppException } from '../../common/errors/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';

const MAX_ADDRESSES = 20;

function toAddress(a: {
  id: string; name: string; phone: string; line1: string; line2: string | null; landmark: string | null;
  city: string; state: string; pincode: string; type: 'HOME' | 'WORK' | 'OTHER'; isDefault: boolean;
}): Address {
  return {
    id: a.id, name: a.name, phone: a.phone, line1: a.line1, line2: a.line2, landmark: a.landmark,
    city: a.city, state: a.state, pincode: a.pincode, type: a.type, isDefault: a.isDefault,
  };
}

@ApiTags('account')
@Controller('me')
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UserContextService,
    private readonly audit: AuditService,
  ) {}

  // ── profile ──────────────────────────────────────────────────────────────
  @Get('profile')
  profile(@CurrentUser() user: AuthUser) {
    return this.users.toSessionUser(user);
  }

  @Patch('profile')
  async updateProfile(@CurrentUser() user: AuthUser, @Body({ schema: updateProfileSchema }) body: z.infer<typeof updateProfileSchema>) {
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.avatarUrl !== undefined ? { avatarUrl: body.avatarUrl } : {}),
        ...(body.marketingOptIn !== undefined ? { marketingOptIn: body.marketingOptIn } : {}),
      },
    });
    await this.users.invalidate(user.id);
    const fresh = await this.users.load(user.id);
    return this.users.toSessionUser(fresh!);
  }

  // ── addresses ────────────────────────────────────────────────────────────
  @Get('addresses')
  async addresses(@CurrentUser() user: AuthUser): Promise<Address[]> {
    const rows = await this.prisma.address.findMany({
      where: { userId: user.id, deletedAt: null },
      orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
    });
    return rows.map(toAddress);
  }

  @Post('addresses')
  async createAddress(@CurrentUser() user: AuthUser, @Body({ schema: addressSchema }) body: AddressInput): Promise<Address> {
    const count = await this.prisma.address.count({ where: { userId: user.id, deletedAt: null } });
    if (count >= MAX_ADDRESSES) throw AppException.badRequest(`You can save up to ${MAX_ADDRESSES} addresses.`);
    const makeDefault = body.isDefault || count === 0;
    const created = await this.prisma.$transaction(async (tx) => {
      if (makeDefault) await tx.address.updateMany({ where: { userId: user.id, isDefault: true }, data: { isDefault: false } });
      return tx.address.create({ data: { ...body, line2: body.line2 ?? null, landmark: body.landmark ?? null, isDefault: makeDefault, userId: user.id } });
    });
    return toAddress(created);
  }

  @Patch('addresses/:id')
  async updateAddress(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body({ schema: addressSchema.partial() }) body: Partial<AddressInput>,
  ): Promise<Address> {
    const existing = await this.prisma.address.findFirst({ where: { id, userId: user.id, deletedAt: null } });
    if (!existing) throw AppException.notFound('Address');
    const updated = await this.prisma.$transaction(async (tx) => {
      if (body.isDefault) await tx.address.updateMany({ where: { userId: user.id, isDefault: true, id: { not: id } }, data: { isDefault: false } });
      return tx.address.update({
        where: { id },
        data: { ...body, ...(body.isDefault === false && existing.isDefault ? { isDefault: true } : {}) },
      });
    });
    return toAddress(updated);
  }

  @Post('addresses/:id/default')
  async setDefault(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<Address> {
    const existing = await this.prisma.address.findFirst({ where: { id, userId: user.id, deletedAt: null } });
    if (!existing) throw AppException.notFound('Address');
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.address.updateMany({ where: { userId: user.id, isDefault: true }, data: { isDefault: false } });
      return tx.address.update({ where: { id }, data: { isDefault: true } });
    });
    return toAddress(updated);
  }

  /** Soft delete: past orders keep their own address snapshot. */
  @Delete('addresses/:id')
  @HttpCode(204)
  async deleteAddress(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const existing = await this.prisma.address.findFirst({ where: { id, userId: user.id, deletedAt: null } });
    if (!existing) throw AppException.notFound('Address');
    await this.prisma.$transaction(async (tx) => {
      await tx.address.update({ where: { id }, data: { deletedAt: new Date(), isDefault: false } });
      if (existing.isDefault) {
        const next = await tx.address.findFirst({ where: { userId: user.id, deletedAt: null }, orderBy: { updatedAt: 'desc' } });
        if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
      }
    });
  }

  // ── privacy (DPDP Act 2023: consent, access, erasure) ───────────────────
  @Put('privacy')
  async privacy(@CurrentUser() user: AuthUser, @Body({ schema: privacySettingsSchema }) body: z.infer<typeof privacySettingsSchema>) {
    await this.prisma.user.update({ where: { id: user.id }, data: { personalizationEnabled: body.personalizationEnabled } });
    if (!body.personalizationEnabled) await this.prisma.productView.deleteMany({ where: { userId: user.id } });
    await this.users.invalidate(user.id);
    return { personalizationEnabled: body.personalizationEnabled };
  }

  /** Clear browsing history (recently viewed + recommendation signals). */
  @Delete('history')
  @HttpCode(204)
  async clearHistory(@CurrentUser() user: AuthUser) {
    await this.prisma.productView.deleteMany({ where: { userId: user.id } });
  }

  /** Machine-readable export of the user's personal data. */
  @Get('data-export')
  async exportData(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    const data = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true, name: true, email: true, phone: true, createdAt: true, marketingOptIn: true, personalizationEnabled: true,
        addresses: { where: { deletedAt: null } },
        orders: { include: { items: { select: { title: true, quantity: true, lineTotalPaise: true, status: true } } } },
        reviews: { select: { productId: true, rating: true, title: true, body: true, createdAt: true } },
        wishlist: { select: { items: { select: { productId: true, createdAt: true } } } },
        productViews: { select: { productId: true, viewedAt: true, count: true } },
        notifications: { select: { title: true, body: true, createdAt: true }, take: 500 },
      },
    });
    await this.audit.record({ action: 'privacy.export', entityType: 'User', entityId: user.id, actorId: user.id });
    res.setHeader('Content-Disposition', `attachment; filename="rshub-data-${user.id}.json"`);
    return { exportedAt: new Date().toISOString(), data };
  }

  /** Request account deletion — reviewed by support because of legal retention (invoices, GST). */
  @Post('data-requests')
  async dataRequest(@CurrentUser() user: AuthUser, @Body({ schema: z.object({ type: z.enum(['EXPORT', 'DELETE']), note: z.string().max(500).optional() }) }) body: { type: 'EXPORT' | 'DELETE'; note?: string }) {
    const pending = await this.prisma.dataRequest.findFirst({ where: { userId: user.id, type: body.type, status: 'PENDING' } });
    if (pending) return { id: pending.id, status: pending.status };
    const r = await this.prisma.dataRequest.create({ data: { userId: user.id, type: body.type, note: body.note ?? null } });
    await this.audit.record({ action: `privacy.request_${body.type.toLowerCase()}`, entityType: 'DataRequest', entityId: r.id, actorId: user.id });
    return { id: r.id, status: r.status };
  }
}
