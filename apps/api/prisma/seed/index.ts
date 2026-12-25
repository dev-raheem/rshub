import { seedSuperAdmin } from './admin.js';
import { seedCategories } from './categories.js';
import { createSeedClient } from './client.js';
import { seedRbac } from './rbac.js';

/**
 * pnpm db:seed — idempotent. Core data (roles, permissions, categories, super admin) always;
 * demo catalog (sellers, products, coupons, banners, homepage) via ./demo.ts when present.
 */
async function main(): Promise<void> {
  const prisma = createSeedClient();
  try {
    await seedRbac(prisma);
    console.log('✔ roles & permissions');
    const cats = await seedCategories(prisma);
    console.log(`✔ ${cats.size} categories`);
    const admin = await seedSuperAdmin(prisma);
    if (admin) console.log(`✔ super admin ${admin.email}`);
    if (process.env.SEED_DEMO !== 'false') {
      const demo = await import('./demo.js').catch((err: NodeJS.ErrnoException) => {
        if (err.code === 'ERR_MODULE_NOT_FOUND') return null;
        throw err;
      });
      if (demo) await demo.seedDemo(prisma, cats);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
