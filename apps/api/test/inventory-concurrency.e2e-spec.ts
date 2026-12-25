import { InventoryService } from '../src/modules/inventory/inventory.service.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createProduct, createSeller, createUser } from './helpers/factories.js';

describe('InventoryService concurrency (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp({ features: [] });
    await t.reset();
  });
  afterAll(async () => t.close());

  it('concurrent delta adjustments never lose updates', async () => {
    const { seller } = await createSeller(t.prisma);
    const { variants } = await createProduct(t.prisma, seller.id, { stock: 12 });
    const actor = await createUser(t.prisma);
    const inv = t.app.get(InventoryService);
    await Promise.all(Array.from({ length: 10 }, () => inv.adjust(variants[0]!.id, { mode: 'delta', value: 1 }, actor.id)));
    const row = await t.prisma.inventory.findUniqueOrThrow({ where: { variantId: variants[0]!.id } });
    expect(row.stock).toBe(22);
    const logs = await t.prisma.inventoryLog.count({ where: { variantId: variants[0]!.id, reason: 'ADJUSTMENT' } });
    expect(logs).toBe(10);
  });

  it('reserve and adjust interleave without overselling', async () => {
    const { seller } = await createSeller(t.prisma);
    const { variants } = await createProduct(t.prisma, seller.id, { stock: 5 });
    const actor = await createUser(t.prisma);
    const inv = t.app.get(InventoryService);
    const id = variants[0]!.id;
    const results = await Promise.allSettled([
      ...Array.from({ length: 8 }, (_, i) => t.prisma.$transaction((tx) => inv.reserve(tx, [{ variantId: id, quantity: 1 }], `order-${i}`))),
      inv.adjust(id, { mode: 'delta', value: 2 }, actor.id),
    ]);
    const reserved = results.slice(0, 8).filter((r) => r.status === 'fulfilled').length;
    const row = await t.prisma.inventory.findUniqueOrThrow({ where: { variantId: id } });
    expect(row.stock).toBeGreaterThanOrEqual(0);
    expect(row.stock).toBe(5 + 2 - reserved);
  });
});
