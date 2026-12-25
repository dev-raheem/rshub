import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ALL_PERMISSIONS, type Permission, zEmail, zId, zName } from '@rshub/shared';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators.js';
import { pageQuerySchema } from '../../common/http/pagination.js';
import { StaffService } from './staff.service.js';

const zPermission = z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]]);
const zRoleKeyRef = z.string().trim().min(1).max(40);

const createRoleSchema = z.object({
  key: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/, 'Use UPPER_SNAKE_CASE, e.g. CONTENT_EDITOR'),
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(300).nullable().optional(),
  permissions: z.array(zPermission).min(1, 'Choose at least one permission').max(ALL_PERMISSIONS.length),
});

const updateRoleSchema = z
  .object({
    name: z.string().trim().min(2).max(60).optional(),
    description: z.string().trim().max(300).nullable().optional(),
    permissions: z.array(zPermission).min(1, 'Choose at least one permission').max(ALL_PERMISSIONS.length).optional(),
  })
  .refine((v) => v.name !== undefined || v.description !== undefined || v.permissions !== undefined, 'Nothing to update');

const inviteSchema = z.object({
  email: zEmail,
  name: zName.optional(),
  roleKeys: z.array(zRoleKeyRef).min(1, 'Choose at least one role').max(10),
});

const setRolesSchema = z.object({ roleKeys: z.array(zRoleKeyRef).max(10) });

const staffQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
});

@ApiTags('admin: staff & roles')
@Controller('admin')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get('permissions')
  @RequirePermissions('roles.manage')
  permissions() {
    return this.staff.permissions();
  }

  @Get('roles')
  @RequirePermissions('roles.manage')
  roles() {
    return this.staff.listRoles();
  }

  @Post('roles')
  @RequirePermissions('roles.manage')
  createRole(@CurrentUser() actor: AuthUser, @Body({ schema: createRoleSchema }) body: z.infer<typeof createRoleSchema>) {
    return this.staff.createRole(actor, body);
  }

  @Patch('roles/:id')
  @RequirePermissions('roles.manage')
  updateRole(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: zId }) id: string,
    @Body({ schema: updateRoleSchema }) body: z.infer<typeof updateRoleSchema>,
  ) {
    return this.staff.updateRole(actor, id, body);
  }

  @Delete('roles/:id')
  @HttpCode(204)
  @RequirePermissions('roles.manage')
  async deleteRole(@Param('id', { schema: zId }) id: string) {
    await this.staff.deleteRole(id);
  }

  @Get('staff')
  @RequirePermissions('roles.manage')
  list(@Query({ schema: staffQuerySchema }) q: z.infer<typeof staffQuerySchema>) {
    return this.staff.listStaff(q);
  }

  @Post('staff')
  @RequirePermissions('roles.manage')
  invite(@CurrentUser() actor: AuthUser, @Body({ schema: inviteSchema }) body: z.infer<typeof inviteSchema>) {
    return this.staff.invite(actor, body);
  }

  @Post('staff/:userId/resend-invite')
  @HttpCode(200)
  @RequirePermissions('roles.manage')
  resendInvite(@CurrentUser() actor: AuthUser, @Param('userId', { schema: zId }) userId: string) {
    return this.staff.resendInvite(actor, userId);
  }

  @Patch('staff/:userId/roles')
  @RequirePermissions('roles.manage')
  setRoles(
    @CurrentUser() actor: AuthUser,
    @Param('userId', { schema: zId }) userId: string,
    @Body({ schema: setRolesSchema }) body: z.infer<typeof setRolesSchema>,
  ) {
    return this.staff.setRoles(actor, userId, body.roleKeys);
  }
}
