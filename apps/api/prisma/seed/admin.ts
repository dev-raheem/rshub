import argon2 from 'argon2';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

/** Creates/updates the bootstrap Super Admin from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD. */
export async function seedSuperAdmin(prisma: PrismaClient): Promise<{ email: string } | null> {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) {
    console.warn('⚠  SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set — skipping super admin');
    return null;
  }
  if (password.length < 10) throw new Error('SEED_ADMIN_PASSWORD must be at least 10 characters');
  const role = await prisma.role.findUniqueOrThrow({ where: { key: 'SUPER_ADMIN' } });
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
  const user = await prisma.user.upsert({
    where: { email },
    create: { email, name: 'RSHUB Super Admin', passwordHash, emailVerifiedAt: new Date() },
    update: {},
  });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: role.id } },
    create: { userId: user.id, roleId: role.id },
    update: {},
  });
  return { email };
}
