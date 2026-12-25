import argon2 from 'argon2';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { recomputeProductDenorm } from '../../src/modules/catalog/product-card.js';
import type { PrismaService } from '../../src/common/prisma/prisma.service.js';
import { BearerClient } from './clients.js';

/**
 * Shared e2e factories. Workstreams needing more fixtures should add their own
 * `test/helpers/<area>.ts` instead of editing this file.
 */
let seq = 0;
const uniq = () => `${Date.now().toString(36)}${(seq++).toString(36)}`;
export const TEST_PASSWORD = 'Passw0rd!123';
let cachedHash: string | null = null;

export async function createUser(
  prisma: PrismaService,
  opts: { email?: string; name?: string; phone?: string | null; roles?: string[]; password?: string; emailVerified?: boolean } = {},
) {
  cachedHash ??= await argon2.hash(TEST_PASSWORD, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
  const passwordHash = opts.password ? await argon2.hash(opts.password, { type: argon2.argon2id }) : cachedHash;
  const roles = await prisma.role.findMany({ where: { key: { in: opts.roles ?? ['CUSTOMER'] } } });
  return prisma.user.create({
    data: {
      email: opts.email ?? `user_${uniq()}@test.rshub`,
      name: opts.name ?? 'Test User',
      phone: opts.phone ?? null,
      passwordHash,
      emailVerifiedAt: opts.emailVerified === false ? null : new Date(),
      roles: { create: roles.map((r) => ({ roleId: r.id })) },
    },
  });
}

/** Log in via the API as a mobile client and return a Bearer client. */
export async function loginBearer(app: NestExpressApplication, email: string, password = TEST_PASSWORD): Promise<BearerClient> {
  const res = await request(app.getHttpServer()).post('/api/v1/auth/login').set('X-Client', 'mobile').send({ identifier: email, password });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return new BearerClient(app, res.body.token as string, res.body.user.id as string);
}

/** Convenience: create a user with roles and return an authenticated Bearer client. */
export async function userClient(app: NestExpressApplication, prisma: PrismaService, roles: string[] = ['CUSTOMER']) {
  const user = await createUser(prisma, { roles });
  return { user, client: await loginBearer(app, user.email!) };
}

export async function createAddress(prisma: PrismaService, userId: string, state = 'MH') {
  return prisma.address.create({
    data: { userId, name: 'Asha Verma', phone: '+919876543210', line1: '12 MG Road', city: 'Pune', state, pincode: '411001', isDefault: true },
  });
}

/** An APPROVED seller (with its own user account) in `state`. */
export async function createSeller(prisma: PrismaService, opts: { state?: string; status?: 'APPROVED' | 'PENDING_REVIEW' } = {}) {
  const user = await createUser(prisma, { roles: ['CUSTOMER', 'SELLER'] });
  const id = uniq();
  const seller = await prisma.seller.create({
    data: {
      userId: user.id,
      storeName: `Store ${id}`,
      slug: `store-${id}`,
      legalName: `Store ${id} Pvt Ltd`,
      businessType: 'PRIVATE_LIMITED',
      panEncrypted: 'v1.test.test.test',
      panMasked: '••••••1234F',
      email: user.email!,
      phone: '+919800000000',
      pickupLine1: '1 Industrial Area',
      pickupCity: 'Mumbai',
      pickupState: opts.state ?? 'MH',
      pickupPincode: '400001',
      bankAccountHolder: 'Store Owner',
      bankAccountEncrypted: 'v1.test.test.test',
      bankAccountMasked: '••••••7890',
      bankIfsc: 'HDFC0000001',
      bankName: 'HDFC Bank',
      status: opts.status ?? 'APPROVED',
      approvedAt: opts.status === 'PENDING_REVIEW' ? null : new Date(),
    },
  });
  return { user, seller };
}

/** An ACTIVE product with N variants and stock, in an existing category (default: "mobiles"). */
export async function createProduct(
  prisma: PrismaService,
  sellerId: string,
  opts: { categorySlug?: string; title?: string; pricePaise?: number; mrpPaise?: number; stock?: number; variants?: number; isCodAvailable?: boolean; gstRateBps?: number } = {},
) {
  const category = await prisma.category.findUniqueOrThrow({ where: { slug: opts.categorySlug ?? 'mobiles' } });
  const id = uniq();
  const product = await prisma.product.create({
    data: {
      sellerId,
      categoryId: category.id,
      title: opts.title ?? `Test Phone ${id}`,
      slug: `test-phone-${id}`,
      description: 'A test product with a sufficiently long description for validation.',
      highlights: ['Great battery', 'Fast charging'],
      hsnCode: category.hsnCode ?? '8517',
      gstRateBps: opts.gstRateBps ?? category.gstRateBps,
      status: 'ACTIVE',
      publishedAt: new Date(),
      isCodAvailable: opts.isCodAvailable ?? true,
      images: { create: [{ url: 'https://cdn.test/p1.webp', position: 0 }, { url: 'https://cdn.test/p2.webp', position: 1 }] },
    },
  });
  const variants = [];
  for (let i = 0; i < (opts.variants ?? 1); i++) {
    variants.push(
      await prisma.productVariant.create({
        data: {
          productId: product.id,
          sku: `SKU-${id}-${i}`,
          color: i === 0 ? 'Black' : `Color${i}`,
          pricePaise: (opts.pricePaise ?? 1_499_900) + i * 100_000,
          mrpPaise: (opts.mrpPaise ?? 1_999_900) + i * 100_000,
          isDefault: i === 0,
          inventory: { create: { stock: opts.stock ?? 10 } },
        },
      }),
    );
  }
  await recomputeProductDenorm(prisma as never, product.id);
  return { product, variants, category };
}
