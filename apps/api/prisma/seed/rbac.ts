import { PERMISSIONS, SYSTEM_ROLES, type SystemRole } from '@rshub/shared';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

/** Idempotently upserts the permission catalogue and system roles (safe to run on every deploy). */
export async function seedRbac(prisma: PrismaClient): Promise<void> {
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await prisma.permission.upsert({ where: { key }, create: { key, description }, update: { description } });
  }
  const perms = await prisma.permission.findMany({ select: { id: true, key: true } });
  const idOf = new Map(perms.map((p) => [p.key, p.id]));
  for (const [key, def] of Object.entries(SYSTEM_ROLES) as [SystemRole, (typeof SYSTEM_ROLES)[SystemRole]][]) {
    const role = await prisma.role.upsert({
      where: { key },
      create: { key, name: def.name, description: def.description, isSystem: true },
      update: { name: def.name, description: def.description, isSystem: true },
    });
    const wanted = def.permissions.map((p) => idOf.get(p)!).filter(Boolean);
    await prisma.rolePermission.deleteMany({ where: { roleId: role.id, permissionId: { notIn: wanted } } });
    for (const permissionId of wanted) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId } },
        create: { roleId: role.id, permissionId },
        update: {},
      });
    }
  }
}
