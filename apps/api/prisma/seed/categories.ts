import { DEFAULT_CATEGORY_TREE, type CategorySeed } from '@rshub/shared';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

/** Idempotently creates the initial category tree (by slug) with materialised paths. */
export async function seedCategories(prisma: PrismaClient): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  const walk = async (nodes: CategorySeed[], parent: { id: string; path: string; depth: number } | null) => {
    let order = 0;
    for (const n of nodes) {
      const cat = await prisma.category.upsert({
        where: { slug: n.slug },
        create: { name: n.name, slug: n.slug, gstRateBps: n.gstRateBps, hsnCode: n.hsnCode, parentId: parent?.id ?? null, sortOrder: order, depth: parent ? parent.depth + 1 : 0 },
        update: { name: n.name, parentId: parent?.id ?? null, depth: parent ? parent.depth + 1 : 0 },
      });
      const path = parent ? `${parent.path}/${cat.id}` : cat.id;
      await prisma.category.update({ where: { id: cat.id }, data: { path } });
      ids.set(n.slug, cat.id);
      order += 1;
      if (n.children) await walk(n.children, { id: cat.id, path, depth: parent ? parent.depth + 1 : 0 });
    }
  };
  await walk(DEFAULT_CATEGORY_TREE, null);
  return ids;
}
