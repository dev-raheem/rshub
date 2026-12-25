import { Injectable, Logger } from '@nestjs/common';
import { PERMISSIONS, type Paginated, type Permission } from '@rshub/shared';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { UserContextService } from '../../common/auth/user-context.service.js';
import { AuditService } from '../../common/audit/audit.service.js';
import { CryptoService } from '../../common/crypto/crypto.service.js';
import { AppException } from '../../common/errors/app-exception.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { renderEmail } from '../../common/messaging/email-template.js';
import { MailService } from '../../common/messaging/mail.service.js';
import { Prisma, PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { AppConfig } from '../../config/app-config.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AdminErrorCode } from './admin-errors.js';
import { countOtherActiveSuperAdmins, loadActor, lockRbac } from './rbac-tx.js';
import { assertRoleChangeAllowed, escalatedPermissions, type RbacActor } from './staff-rules.js';

/** Staff invitations reuse the PASSWORD_RESET token flow but stay valid for 72 hours. */
export const STAFF_INVITE_TTL_HOURS = 72;

export interface RoleView {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: Permission[];
  userCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StaffMemberView {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
  roles: { id: string; key: string; name: string; isSystem: boolean; isStaffRole: boolean }[];
  permissions: Permission[];
  /** true while the invited user has not set a password yet */
  invitePending: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface InviteResult {
  staff: StaffMemberView;
  /** a new account was created (false: roles were added to an existing account) */
  invited: boolean;
  /** whether the set-password / access email was handed to the mail transport */
  emailSent: boolean;
}

const roleWithPerms = {
  permissions: { select: { permission: { select: { key: true } } } },
} satisfies Prisma.RoleInclude;

const staffUserSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  status: true,
  passwordHash: true,
  lastLoginAt: true,
  createdAt: true,
  roles: { select: { role: { select: { id: true, key: true, name: true, isSystem: true, ...roleWithPerms } } } },
} satisfies Prisma.UserSelect;

type StaffUserRow = Prisma.UserGetPayload<{ select: typeof staffUserSelect }>;
type RoleRow = Prisma.RoleGetPayload<{ include: typeof roleWithPerms }>;

/** A role is a staff role when it carries at least one permission. */
export const staffRoleFilter = { permissions: { some: {} } } satisfies Prisma.RoleWhereInput;

const permsOf = (r: RoleRow | StaffUserRow['roles'][number]['role']): Permission[] =>
  r.permissions.map((p) => p.permission.key as Permission);

@Injectable()
export class StaffService {
  private readonly logger = new Logger(StaffService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly userContext: UserContextService,
    private readonly crypto: CryptoService,
    private readonly mail: MailService,
    private readonly notifications: NotificationsService,
    private readonly config: AppConfig,
  ) {}

  // ── permissions & roles ───────────────────────────────────────────────────
  permissions(): { key: Permission; description: string }[] {
    return (Object.entries(PERMISSIONS) as [Permission, string][]).map(([key, description]) => ({ key, description }));
  }

  async listRoles(): Promise<RoleView[]> {
    const roles = await this.prisma.role.findMany({
      include: { ...roleWithPerms, _count: { select: { users: true } } },
      orderBy: [{ isSystem: 'desc' }, { key: 'asc' }],
    });
    return roles.map((r) => this.toRoleView(r, r._count.users));
  }

  async createRole(actor: AuthUser, input: { key: string; name: string; description?: string | null; permissions: Permission[] }): Promise<RoleView> {
    const existing = await this.prisma.role.findUnique({ where: { key: input.key }, select: { id: true } });
    if (existing) throw AppException.conflict('A role with this key already exists.', AdminErrorCode.ROLE_KEY_TAKEN);
    const role = await this.prisma.$transaction(async (tx) => {
      this.assertNoEscalation(await loadActor(tx, actor.id), input.permissions);
      const created = await tx.role.create({
        data: {
          key: input.key,
          name: input.name,
          description: input.description ?? null,
          isSystem: false,
          permissions: { create: await this.permissionLinks(tx, input.permissions) },
        },
        include: roleWithPerms,
      });
      await this.audit.record(
        { action: 'role.create', entityType: 'Role', entityId: created.id, after: { key: created.key, name: created.name, permissions: input.permissions } },
        tx,
      );
      return created;
    });
    return this.toRoleView(role, 0);
  }

  async updateRole(
    actor: AuthUser,
    id: string,
    input: { name?: string; description?: string | null; permissions?: Permission[] },
  ): Promise<RoleView> {
    const { role, holders } = await this.prisma.$transaction(async (tx) => {
      const before = await tx.role.findUnique({ where: { id }, include: roleWithPerms });
      if (!before) throw AppException.notFound('Role');
      if (before.isSystem && input.permissions !== undefined) {
        throw AppException.forbidden(
          'System role permissions are fixed. You can change only the name and description, or create a custom role.',
          AdminErrorCode.SYSTEM_ROLE_IMMUTABLE,
        );
      }
      const beforePerms = permsOf(before);
      if (input.permissions !== undefined) {
        this.assertNoEscalation(await loadActor(tx, actor.id), input.permissions, beforePerms);
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        await tx.rolePermission.createMany({ data: (await this.permissionLinks(tx, input.permissions)).map((l) => ({ ...l, roleId: id })) });
      }
      const updated = await tx.role.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
        },
        include: { ...roleWithPerms, _count: { select: { users: true } } },
      });
      await this.audit.record(
        {
          action: 'role.update',
          entityType: 'Role',
          entityId: id,
          before: { name: before.name, description: before.description, permissions: beforePerms },
          after: { name: updated.name, description: updated.description, permissions: permsOf(updated) },
        },
        tx,
      );
      const users = input.permissions !== undefined ? await tx.userRole.findMany({ where: { roleId: id }, select: { userId: true } }) : [];
      return { role: updated, holders: users.map((u) => u.userId) };
    });
    await Promise.all(holders.map((u) => this.userContext.invalidate(u)));
    return this.toRoleView(role, role._count.users);
  }

  async deleteRole(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const role = await tx.role.findUnique({ where: { id }, include: { ...roleWithPerms, _count: { select: { users: true } } } });
      if (!role) throw AppException.notFound('Role');
      if (role.isSystem) throw AppException.forbidden('System roles cannot be deleted.', AdminErrorCode.SYSTEM_ROLE_IMMUTABLE);
      if (role._count.users > 0) {
        throw AppException.conflict(`This role is assigned to ${role._count.users} user(s). Remove it from them first.`, AdminErrorCode.ROLE_IN_USE);
      }
      await tx.role.delete({ where: { id } });
      await this.audit.record({ action: 'role.delete', entityType: 'Role', entityId: id, before: { key: role.key, name: role.name, permissions: permsOf(role) } }, tx);
    });
  }

  // ── staff ─────────────────────────────────────────────────────────────────
  async listStaff(q: { page: number; pageSize: number; q?: string; status?: 'ACTIVE' | 'SUSPENDED' }): Promise<Paginated<StaffMemberView>> {
    const term = q.q?.trim();
    const where: Prisma.UserWhereInput = {
      status: q.status ?? { not: 'DELETED' },
      roles: { some: { role: staffRoleFilter } },
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: 'insensitive' } },
              { email: { contains: term, mode: 'insensitive' } },
              { id: term },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({ where, select: staffUserSelect, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], ...skipTake(q) }),
      this.prisma.user.count({ where }),
    ]);
    return paginated(rows.map((r) => this.toStaffView(r)), total, q);
  }

  /** Invite a new staff member by email, or add staff roles to an existing account. */
  async invite(actor: AuthUser, input: { email: string; name?: string; roleKeys: string[] }): Promise<InviteResult> {
    const existing = await this.prisma.user.findUnique({ where: { email: input.email }, select: { id: true, status: true } });
    if (existing) {
      if (existing.status !== 'ACTIVE') {
        throw AppException.conflict('This account is suspended. Reactivate it before granting staff access.', AdminErrorCode.ACCOUNT_SUSPENDED);
      }
      const { staff, added } = await this.changeRoles(actor, existing.id, input.roleKeys, 'add');
      let emailSent = false;
      if (added.length > 0 && staff.email) {
        const roleNames = staff.roles.filter((r) => added.includes(r.key)).map((r) => r.name).join(', ');
        await this.notifications.notify(staff.id, {
          type: 'SYSTEM',
          title: 'Staff access granted',
          body: `You now have RSHUB staff access: ${roleNames}.`,
          push: false,
          email: renderEmail({
            subject: 'Your RSHUB staff access',
            heading: 'You have been given staff access',
            paragraphs: [`${actor.name} gave you access to the RSHUB admin panel with: ${roleNames}.`, 'Sign in with your existing RSHUB account to get started.'],
            cta: { label: 'Open RSHUB Admin', url: `${this.webUrl()}/admin` },
          }),
        });
        emailSent = true;
      }
      return { staff, invited: false, emailSent };
    }

    if (this.config.isProd && !this.mail.configured) throw AppException.notConfigured('Email (SMTP)');
    const token = this.crypto.randomToken(32);
    const user = await this.prisma.$transaction(async (tx) => {
      await lockRbac(tx);
      const actorRbac = await loadActor(tx, actor.id);
      const roles = await this.resolveStaffRoles(tx, input.roleKeys);
      assertRoleChangeAllowed({
        actor: actorRbac,
        targetId: '',
        current: [],
        next: roles.map((r) => r.key),
        grantedPermissions: roles.flatMap(permsOf),
        otherActiveSuperAdmins: 1,
      });
      const created = await tx.user.create({
        data: {
          email: input.email,
          name: input.name ?? defaultNameFromEmail(input.email),
          roles: { create: roles.map((r) => ({ roleId: r.id })) },
          verificationTokens: {
            create: {
              purpose: 'PASSWORD_RESET',
              tokenHash: this.crypto.sha256(token),
              expiresAt: new Date(Date.now() + STAFF_INVITE_TTL_HOURS * 3_600_000),
            },
          },
        },
        select: staffUserSelect,
      });
      await this.audit.record(
        { action: 'staff.invite', entityType: 'User', entityId: created.id, after: { email: created.email, name: created.name, roles: roles.map((r) => r.key) } },
        tx,
      );
      return created;
    });
    const staff = this.toStaffView(user);
    const emailSent = await this.sendInviteEmail(staff, token, actor.name);
    return { staff, invited: true, emailSent };
  }

  /** Re-issue the set-password link for an invited staff member who has not set a password yet. */
  async resendInvite(actor: AuthUser, userId: string): Promise<{ emailSent: boolean }> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, status: { not: 'DELETED' }, roles: { some: { role: staffRoleFilter } } },
      select: staffUserSelect,
    });
    if (!user) throw AppException.notFound('Staff member');
    if (user.passwordHash || user.status !== 'ACTIVE' || !user.email) {
      throw AppException.conflict('This staff member has already set a password or cannot sign in.', AdminErrorCode.INVITE_NOT_PENDING);
    }
    if (this.config.isProd && !this.mail.configured) throw AppException.notConfigured('Email (SMTP)');
    const token = this.crypto.randomToken(32);
    await this.prisma.$transaction(async (tx) => {
      await tx.verificationToken.updateMany({ where: { userId, purpose: 'PASSWORD_RESET', usedAt: null }, data: { usedAt: new Date() } });
      await tx.verificationToken.create({
        data: {
          userId,
          purpose: 'PASSWORD_RESET',
          tokenHash: this.crypto.sha256(token),
          expiresAt: new Date(Date.now() + STAFF_INVITE_TTL_HOURS * 3_600_000),
        },
      });
      await this.audit.record({ action: 'staff.invite_resend', entityType: 'User', entityId: userId }, tx);
    });
    return { emailSent: await this.sendInviteEmail(this.toStaffView(user), token, actor.name) };
  }

  /** Replace the user's staff roles (non-staff roles such as CUSTOMER / SELLER are left untouched). */
  async setRoles(actor: AuthUser, userId: string, roleKeys: string[]): Promise<StaffMemberView> {
    return (await this.changeRoles(actor, userId, roleKeys, 'replace')).staff;
  }

  private async changeRoles(
    actor: AuthUser,
    userId: string,
    roleKeys: string[],
    mode: 'add' | 'replace',
  ): Promise<{ staff: StaffMemberView; added: string[] }> {
    const result = await this.prisma.$transaction(async (tx) => {
      await lockRbac(tx);
      const actorRbac = await loadActor(tx, actor.id);
      const target = await tx.user.findUnique({ where: { id: userId }, select: staffUserSelect });
      if (!target || target.status === 'DELETED') throw AppException.notFound('User');
      const wanted = await this.resolveStaffRoles(tx, roleKeys, mode === 'replace');
      const currentStaff = target.roles.filter((r) => r.role.permissions.length > 0).map((r) => r.role);
      const currentKeys = currentStaff.map((r) => r.key);
      const nextKeys = mode === 'replace' ? wanted.map((r) => r.key) : [...new Set([...currentKeys, ...wanted.map((r) => r.key)])];
      const added = wanted.filter((r) => !currentKeys.includes(r.key));
      const removed = currentStaff.filter((r) => !nextKeys.includes(r.key));
      assertRoleChangeAllowed({
        actor: actorRbac,
        targetId: target.id,
        current: currentKeys,
        next: nextKeys,
        grantedPermissions: added.flatMap(permsOf),
        otherActiveSuperAdmins: await countOtherActiveSuperAdmins(tx, target.id),
      });
      if (added.length === 0 && removed.length === 0) return { user: target, added: [] as string[] };
      if (removed.length) await tx.userRole.deleteMany({ where: { userId, roleId: { in: removed.map((r) => r.id) } } });
      if (added.length) await tx.userRole.createMany({ data: added.map((r) => ({ userId, roleId: r.id })), skipDuplicates: true });
      await this.audit.record(
        { action: 'staff.roles_update', entityType: 'User', entityId: userId, before: { roles: currentKeys }, after: { roles: nextKeys } },
        tx,
      );
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: staffUserSelect });
      return { user, added: added.map((r) => r.key) };
    });
    await this.userContext.invalidate(userId);
    return { staff: this.toStaffView(result.user), added: result.added };
  }

  /** Load roles by key; every key must exist and be a staff role (≥ 1 permission). */
  private async resolveStaffRoles(tx: Tx, keys: string[], allowEmpty = false): Promise<RoleRow[]> {
    const unique = [...new Set(keys)];
    if (unique.length === 0 && !allowEmpty) throw AppException.badRequest('Choose at least one role.', AdminErrorCode.NOT_A_STAFF_ROLE);
    const roles = await tx.role.findMany({ where: { key: { in: unique } }, include: roleWithPerms });
    const missing = unique.filter((k) => !roles.some((r) => r.key === k));
    if (missing.length) throw AppException.badRequest(`Unknown role(s): ${missing.join(', ')}`, AdminErrorCode.UNKNOWN_ROLE, { missing });
    const nonStaff = roles.filter((r) => r.permissions.length === 0).map((r) => r.key);
    if (nonStaff.length) {
      throw AppException.badRequest(`These roles carry no admin permissions: ${nonStaff.join(', ')}`, AdminErrorCode.NOT_A_STAFF_ROLE, { roles: nonStaff });
    }
    return roles;
  }

  private assertNoEscalation(actor: RbacActor, wanted: Permission[], existing: Permission[] = []): void {
    const missing = escalatedPermissions(actor, wanted, existing);
    if (missing.length) {
      throw new AppException(403, AdminErrorCode.PRIVILEGE_ESCALATION, 'You cannot grant permissions that you do not have yourself.', { missing });
    }
  }

  private async permissionLinks(tx: Tx, keys: Permission[]): Promise<{ permissionId: string }[]> {
    const unique = [...new Set(keys)];
    const rows = await tx.permission.findMany({ where: { key: { in: unique } }, select: { id: true, key: true } });
    if (rows.length !== unique.length) {
      throw AppException.badRequest('Some permissions are not installed on this server. Run the RBAC seed.', AdminErrorCode.UNKNOWN_ROLE);
    }
    return rows.map((r) => ({ permissionId: r.id }));
  }

  private async sendInviteEmail(staff: StaffMemberView, token: string, inviterName: string): Promise<boolean> {
    if (!staff.email) return false;
    const url = `${this.webUrl()}/reset-password?token=${encodeURIComponent(token)}`;
    const roleNames = staff.roles.filter((r) => r.isStaffRole).map((r) => r.name).join(', ');
    try {
      await this.mail.send(
        staff.email,
        renderEmail({
          subject: 'You have been invited to RSHUB Admin',
          heading: `Welcome to the RSHUB team, ${staff.name.split(' ')[0]}!`,
          paragraphs: [
            `${inviterName} has invited you to the RSHUB admin panel${roleNames ? ` as ${roleNames}` : ''}.`,
            'Choose a password to activate your account.',
          ],
          cta: { label: 'Set your password', url },
          footerNote: `This link expires in ${STAFF_INVITE_TTL_HOURS} hours. If you weren't expecting this invitation, you can ignore this email.`,
        }),
      );
      return true;
    } catch (err) {
      this.logger.error(`Staff invite email to user ${staff.id} failed: ${(err as Error).message}`);
      return false;
    }
  }

  private webUrl(): string {
    return this.config.env.WEB_URL.replace(/\/$/, '');
  }

  private toRoleView(r: RoleRow, userCount: number): RoleView {
    return {
      id: r.id,
      key: r.key,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      permissions: permsOf(r),
      userCount,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  toStaffView(u: StaffUserRow): StaffMemberView {
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      status: u.status,
      roles: u.roles.map((r) => ({
        id: r.role.id,
        key: r.role.key,
        name: r.role.name,
        isSystem: r.role.isSystem,
        isStaffRole: r.role.permissions.length > 0,
      })),
      permissions: [...new Set(u.roles.flatMap((r) => permsOf(r.role)))],
      invitePending: !u.passwordHash,
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      createdAt: u.createdAt.toISOString(),
    };
  }
}

export function defaultNameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? '';
  const words = local.replace(/[._+-]+/g, ' ').trim();
  const name = words.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 80);
  return name.length >= 2 ? name : 'RSHUB Staff';
}
