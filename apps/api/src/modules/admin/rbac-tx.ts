import type { Permission } from '@rshub/shared';
import { AppException } from '../../common/errors/app-exception.js';
import type { Tx } from '../../common/prisma/prisma.service.js';
import { type RbacActor, SUPER_ADMIN } from './staff-rules.js';

/**
 * Serialise every change that can affect who holds SUPER_ADMIN (role assignment, suspension,
 * deletion). Transaction-scoped advisory lock: released automatically on commit/rollback, so two
 * Super Admins revoking each other at the same moment cannot both succeed.
 */
export async function lockRbac(tx: Tx): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('rshub:rbac'))`;
}

/** Re-read the acting user's roles/permissions from the database (never from the request cache). */
export async function loadActor(tx: Tx, actorId: string): Promise<RbacActor> {
  const u = await tx.user.findUnique({
    where: { id: actorId },
    select: {
      id: true,
      status: true,
      roles: { select: { role: { select: { key: true, permissions: { select: { permission: { select: { key: true } } } } } } } },
    },
  });
  if (!u || u.status !== 'ACTIVE') throw AppException.forbidden();
  return {
    id: u.id,
    roles: u.roles.map((r) => r.role.key),
    permissions: [...new Set(u.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.key as Permission)))],
  };
}

export function countOtherActiveSuperAdmins(tx: Tx, excludeUserId: string): Promise<number> {
  return tx.user.count({
    where: { id: { not: excludeUserId }, status: 'ACTIVE', roles: { some: { role: { key: SUPER_ADMIN } } } },
  });
}
