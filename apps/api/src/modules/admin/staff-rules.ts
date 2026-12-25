import type { Permission } from '@rshub/shared';
import { AppException } from '../../common/errors/app-exception.js';
import { AdminErrorCode } from './admin-errors.js';

export const SUPER_ADMIN = 'SUPER_ADMIN';

export interface RbacActor {
  id: string;
  roles: string[];
  permissions: Permission[];
}

export interface RoleChange {
  actor: RbacActor;
  targetId: string;
  /** staff role keys the target holds now */
  current: string[];
  /** staff role keys the target will hold */
  next: string[];
  /** union of permissions carried by the roles being ADDED */
  grantedPermissions: Permission[];
  /** ACTIVE users other than the target who hold SUPER_ADMIN */
  otherActiveSuperAdmins: number;
}

/**
 * Guard rules for changing a user's staff roles (pure; unit tested):
 *  1. nobody changes their own roles;
 *  2. only a SUPER_ADMIN may grant or revoke SUPER_ADMIN, or change the roles of a SUPER_ADMIN;
 *  3. nobody grants permissions they do not hold themselves (no privilege escalation);
 *  4. the last active SUPER_ADMIN can never lose the role.
 */
export function assertRoleChangeAllowed(c: RoleChange): void {
  if (c.actor.id === c.targetId) {
    throw AppException.forbidden('You cannot change your own roles. Ask another administrator.', AdminErrorCode.CANNOT_MODIFY_SELF);
  }
  const actorIsSuper = c.actor.roles.includes(SUPER_ADMIN);
  const touchesSuper = c.current.includes(SUPER_ADMIN) || c.next.includes(SUPER_ADMIN);
  if (touchesSuper && !actorIsSuper) {
    throw AppException.forbidden('Only a Super Admin can grant, revoke or change Super Admin access.', AdminErrorCode.SUPER_ADMIN_REQUIRED);
  }
  const held = new Set(c.actor.permissions);
  const missing = [...new Set(c.grantedPermissions)].filter((p) => !held.has(p));
  if (missing.length > 0) {
    throw new AppException(403, AdminErrorCode.PRIVILEGE_ESCALATION, 'You cannot grant permissions that you do not have yourself.', { missing });
  }
  if (c.current.includes(SUPER_ADMIN) && !c.next.includes(SUPER_ADMIN) && c.otherActiveSuperAdmins === 0) {
    throw AppException.conflict('This is the last active Super Admin. Appoint another Super Admin first.', AdminErrorCode.LAST_SUPER_ADMIN);
  }
}

export interface SuspendCheck {
  actor: RbacActor;
  targetId: string;
  targetRoles: string[];
  otherActiveSuperAdmins: number;
}

/** Suspension guard: not yourself; Super Admins only by a Super Admin; never the last active one. */
export function assertSuspendAllowed(c: SuspendCheck): void {
  if (c.actor.id === c.targetId) {
    throw AppException.forbidden('You cannot suspend your own account.', AdminErrorCode.CANNOT_MODIFY_SELF);
  }
  if (c.targetRoles.includes(SUPER_ADMIN)) {
    if (!c.actor.roles.includes(SUPER_ADMIN)) {
      throw AppException.forbidden('Only a Super Admin can suspend another Super Admin.', AdminErrorCode.SUPER_ADMIN_REQUIRED);
    }
    if (c.otherActiveSuperAdmins === 0) {
      throw AppException.conflict('This is the last active Super Admin and cannot be suspended.', AdminErrorCode.LAST_SUPER_ADMIN);
    }
  }
}

/** Permissions a role-definition change would ADD that the actor does not hold. */
export function escalatedPermissions(actor: RbacActor, wanted: Permission[], existing: Permission[] = []): Permission[] {
  const held = new Set(actor.permissions);
  const before = new Set(existing);
  return [...new Set(wanted)].filter((p) => !before.has(p) && !held.has(p));
}
