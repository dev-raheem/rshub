import type { NestExpressApplication } from '@nestjs/platform-express';
import type { PrismaService } from '../../src/common/prisma/prisma.service.js';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { createSeller, loginBearer } from './factories.js';

/** Fixtures for the cart / wishlist / coupons e2e suites. */
let seq = 0;
const uniq = () => `${Date.now().toString(36)}${(seq++).toString(36)}`.toUpperCase();

export async function createCoupon(
  prisma: PrismaService,
  over: Partial<Prisma.CouponUncheckedCreateInput> = {},
) {
  return prisma.coupon.create({
    data: {
      code: over.code ?? `C${uniq()}`,
      type: 'PERCENT',
      value: 1000,
      minOrderPaise: 0,
      usagePerUser: 1,
      isActive: true,
      ...over,
    },
  });
}

/** A minimal placed order for `userId` (enough for first-order checks and CouponRedemption rows). */
export async function createOrder(
  prisma: PrismaService,
  userId: string,
  opts: { status?: Prisma.OrderCreateInput['status']; totalPaise?: number } = {},
) {
  const id = uniq();
  return prisma.order.create({
    data: {
      orderNumber: `RS-T-${id}`,
      userId,
      status: opts.status ?? 'CONFIRMED',
      paymentMethod: 'COD',
      paymentStatus: 'PENDING',
      idempotencyKey: `idem-${id}`,
      shippingAddress: {
        name: 'Asha Verma',
        line1: '12 MG Road',
        city: 'Pune',
        state: 'MH',
        pincode: '411001',
      },
      deliveryState: 'MH',
      itemsMrpPaise: opts.totalPaise ?? 100_000,
      itemsTotalPaise: opts.totalPaise ?? 100_000,
      productDiscountPaise: 0,
      totalPaise: opts.totalPaise ?? 100_000,
    },
  });
}

/** Record that `userId` redeemed `couponId` on a (new) placed order — what the orders workstream writes. */
export async function redeemCoupon(
  prisma: PrismaService,
  couponId: string,
  userId: string,
  discountPaise = 5_000,
) {
  const order = await createOrder(prisma, userId);
  const redemption = await prisma.couponRedemption.create({
    data: { couponId, userId, orderId: order.id, discountPaise },
  });
  await prisma.coupon.update({ where: { id: couponId }, data: { usedCount: { increment: 1 } } });
  return { order, redemption };
}

/** A seller account plus a Bearer client logged in as its owner. */
export async function sellerClient(
  app: NestExpressApplication,
  prisma: PrismaService,
  opts: { status?: 'APPROVED' | 'PENDING_REVIEW'; state?: string } = {},
) {
  const { user, seller } = await createSeller(prisma, opts);
  return { user, seller, client: await loginBearer(app, user.email!) };
}

export async function setStock(prisma: PrismaService, variantId: string, stock: number) {
  await prisma.inventory.update({ where: { variantId }, data: { stock } });
}
