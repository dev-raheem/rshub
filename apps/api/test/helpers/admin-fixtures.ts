import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Permission } from '@rshub/shared';
import type { PrismaService } from '../../src/common/prisma/prisma.service.js';
import type { OrderStatus, PaymentMethod, PaymentStatus } from '../../src/generated/prisma/client.js';
import type { BearerClient } from './clients.js';
import { createUser, loginBearer } from './factories.js';

/** Fixtures for the platform-admin suites (admin*, cms*, reviews*, support*). */
let seq = 0;
const uniq = () => `${Date.now().toString(36)}${(seq++).toString(36)}`.toUpperCase();

export interface Actor {
  user: { id: string; email: string | null; name: string };
  client: BearerClient;
}

/** A user holding the given (system or custom) role keys, logged in as a Bearer client. */
export async function actor(app: NestExpressApplication, prisma: PrismaService, roles: string[], name = 'Test User'): Promise<Actor> {
  const user = await createUser(prisma, { roles, name });
  return { user, client: await loginBearer(app, user.email!) };
}

/** A custom (non-system) role carrying exactly `permissions`. */
export async function customRole(prisma: PrismaService, key: string, permissions: Permission[]) {
  const perms = await prisma.permission.findMany({ where: { key: { in: permissions } } });
  return prisma.role.create({
    data: { key, name: key.replace(/_/g, ' '), isSystem: false, permissions: { create: perms.map((p) => ({ permissionId: p.id })) } },
  });
}

export interface ItemSpec {
  product: { id: string; sellerId: string; categoryId: string; title: string };
  variant: { id: string; sku: string; pricePaise: number; mrpPaise: number };
  quantity?: number;
  unitPricePaise?: number;
  status?: OrderStatus;
}

/**
 * A placed order with real OrderItem rows (what checkout writes). `totalPaise` = Σ line totals +
 * shippingPaise unless overridden.
 */
export async function createOrderWithItems(
  prisma: PrismaService,
  opts: {
    userId: string;
    items: ItemSpec[];
    status?: OrderStatus;
    paymentMethod?: PaymentMethod;
    paymentStatus?: PaymentStatus;
    placedAt?: Date;
    shippingPaise?: number;
    deliveredAt?: Date | null;
  },
) {
  const id = uniq();
  const status = opts.status ?? 'CONFIRMED';
  const lines = opts.items.map((i) => {
    const quantity = i.quantity ?? 1;
    const unit = i.unitPricePaise ?? i.variant.pricePaise;
    const lineTotal = unit * quantity;
    return {
      productId: i.product.id,
      variantId: i.variant.id,
      sellerId: i.product.sellerId,
      title: i.product.title,
      sku: i.variant.sku,
      categoryId: i.product.categoryId,
      imageUrl: 'https://cdn.test/p1.webp',
      quantity,
      unitPricePaise: unit,
      unitMrpPaise: Math.max(i.variant.mrpPaise, unit),
      lineTotalPaise: lineTotal,
      netPaise: lineTotal,
      taxablePaise: Math.round((lineTotal * 100) / 118),
      gstRateBps: 1800,
      hsnCode: '8517',
      status: i.status ?? status,
      deliveredAt: (i.status ?? status) === 'DELIVERED' ? (opts.deliveredAt ?? new Date()) : null,
    };
  });
  const itemsTotal = lines.reduce((s, l) => s + l.lineTotalPaise, 0);
  const itemsMrp = lines.reduce((s, l) => s + l.unitMrpPaise * l.quantity, 0);
  const shipping = opts.shippingPaise ?? 0;
  return prisma.order.create({
    data: {
      orderNumber: `RS-A-${id}`,
      userId: opts.userId,
      status,
      paymentMethod: opts.paymentMethod ?? 'COD',
      paymentStatus: opts.paymentStatus ?? 'PENDING',
      idempotencyKey: `idem-${id}`,
      shippingAddress: { name: 'Asha Verma', phone: '+919876543210', line1: '12 MG Road', city: 'Pune', state: 'MH', pincode: '411001' },
      deliveryState: 'MH',
      itemsMrpPaise: itemsMrp,
      itemsTotalPaise: itemsTotal,
      productDiscountPaise: itemsMrp - itemsTotal,
      shippingPaise: shipping,
      totalPaise: itemsTotal + shipping,
      placedAt: opts.placedAt ?? new Date(),
      deliveredAt: status === 'DELIVERED' ? (opts.deliveredAt ?? new Date()) : null,
      items: { create: lines },
    },
    include: { items: true },
  });
}

/** Audit rows for an action (newest first). */
export function auditRows(prisma: PrismaService, action: string, entityId?: string) {
  return prisma.auditLog.findMany({ where: { action, ...(entityId ? { entityId } : {}) }, orderBy: { createdAt: 'desc' } });
}
