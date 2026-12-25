import type { NestExpressApplication } from '@nestjs/platform-express';
import { slugify } from '@rshub/shared';
import type { PrismaService } from '../../src/common/prisma/prisma.service.js';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { recomputeProductDenorm } from '../../src/modules/catalog/product-card.js';
import type { BearerClient } from './clients.js';
import { createSeller, createUser, loginBearer } from './factories.js';

/** Fixtures for the catalog e2e suites. */
let seq = 0;
const uniq = () => `${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Public URL prefix of product uploads under the e2e storage config (local driver, API_PUBLIC_URL=http://localhost:4000). */
export const UPLOAD_PREFIX = 'http://localhost:4000/media/product/';
export const uploadUrl = (name = uniq()) => `${UPLOAD_PREFIX}2026/12/${name}.webp`;

export async function staffClient(app: NestExpressApplication, prisma: PrismaService, roles: string[] = ['CATALOG_MANAGER']) {
  const user = await createUser(prisma, { roles });
  return { user, client: await loginBearer(app, user.email!) };
}

/** A seller account (status applied BEFORE login so the cached auth context is correct) plus its Bearer client. */
export async function sellerClient(
  app: NestExpressApplication,
  prisma: PrismaService,
  status: 'APPROVED' | 'PENDING_REVIEW' | 'SUSPENDED' | 'REJECTED' = 'APPROVED',
): Promise<{ sellerId: string; slug: string; userId: string; client: BearerClient }> {
  const { user, seller } = await createSeller(prisma, { status: status === 'APPROVED' ? 'APPROVED' : 'PENDING_REVIEW' });
  if (status === 'SUSPENDED' || status === 'REJECTED') {
    await prisma.seller.update({ where: { id: seller.id }, data: { status, suspendedAt: status === 'SUSPENDED' ? new Date() : null } });
  }
  return { sellerId: seller.id, slug: seller.slug, userId: user.id, client: await loginBearer(app, user.email!) };
}

export async function createBrand(prisma: PrismaService, name: string, opts: { isFeatured?: boolean; isActive?: boolean } = {}) {
  return prisma.brand.create({
    data: { name, slug: slugify(name), isFeatured: opts.isFeatured ?? false, isActive: opts.isActive ?? true, logoUrl: `https://cdn.test/${slugify(name)}.webp` },
  });
}

export interface SeedVariant {
  color?: string | null;
  colorHex?: string | null;
  size?: string | null;
  pricePaise?: number;
  mrpPaise?: number;
  stock?: number;
  isActive?: boolean;
  lowStockThreshold?: number;
}

export interface SeedProductOpts {
  title: string;
  description?: string;
  categorySlug?: string;
  brandId?: string | null;
  status?: Prisma.ProductCreateInput['status'];
  deleted?: boolean;
  soldCount?: number;
  ratingAvg?: number;
  ratingCount?: number;
  searchKeywords?: string[];
  isFeatured?: boolean;
  publishedAt?: Date;
  variants?: SeedVariant[];
}

/** Inserts a product directly (bypassing moderation) with full control over ranking/filter fields. */
export async function seedProduct(prisma: PrismaService, sellerId: string, o: SeedProductOpts) {
  const category = await prisma.category.findUniqueOrThrow({ where: { slug: o.categorySlug ?? 'mobiles' } });
  const id = uniq();
  const product = await prisma.product.create({
    data: {
      sellerId,
      categoryId: category.id,
      brandId: o.brandId ?? null,
      title: o.title,
      slug: `${slugify(o.title)}-${id}`,
      description: o.description ?? `${o.title}. Genuine product with GST invoice and easy returns.`,
      highlights: ['Genuine product'],
      hsnCode: category.hsnCode ?? '8517',
      gstRateBps: category.gstRateBps,
      status: o.status ?? 'ACTIVE',
      deletedAt: o.deleted ? new Date() : null,
      publishedAt: (o.status ?? 'ACTIVE') === 'ACTIVE' ? (o.publishedAt ?? new Date()) : null,
      soldCount: o.soldCount ?? 0,
      ratingAvg: o.ratingAvg ?? 0,
      ratingCount: o.ratingCount ?? 0,
      searchKeywords: o.searchKeywords ?? [],
      isFeatured: o.isFeatured ?? false,
      images: { create: [{ url: `https://cdn.test/${id}-1.webp`, position: 0 }, { url: `https://cdn.test/${id}-2.webp`, position: 1 }] },
    },
  });
  const variants = [];
  const specs = o.variants ?? [{}];
  for (let i = 0; i < specs.length; i++) {
    const v = specs[i]!;
    variants.push(
      await prisma.productVariant.create({
        data: {
          productId: product.id,
          sku: `SEED-${id}-${i}`,
          color: v.color === undefined ? null : v.color,
          colorHex: v.colorHex ?? null,
          size: v.size ?? null,
          pricePaise: v.pricePaise ?? 100_000,
          mrpPaise: v.mrpPaise ?? v.pricePaise ?? 120_000,
          isDefault: i === 0,
          isActive: v.isActive ?? true,
          position: i,
          inventory: { create: { stock: v.stock ?? 10, lowStockThreshold: v.lowStockThreshold ?? 5 } },
        },
      }),
    );
  }
  await recomputeProductDenorm(prisma as never, product.id);
  return { product: await prisma.product.findUniqueOrThrow({ where: { id: product.id } }), variants, category };
}

/** A valid seller product payload (productUpsertSchema) with our own upload URLs. */
export function productPayload(categoryId: string, over: Record<string, unknown> = {}) {
  const id = uniq().toUpperCase();
  return {
    title: `Acme Smart Watch ${id}`,
    description: 'A lightweight smart watch with heart-rate tracking, 7-day battery and water resistance.',
    categoryId,
    highlights: ['7-day battery', 'AMOLED display'],
    specifications: [{ group: 'General', items: [{ label: 'Display', value: '1.4 inch AMOLED' }] }],
    hsnCode: '9102',
    gstRateBps: 1800,
    images: [{ url: uploadUrl(), alt: 'Front view' }, { url: uploadUrl(), variantSku: `W-${id}-BLU` }] as { url: string; alt?: string; variantSku?: string }[],
    variants: [
      { sku: `W-${id}-BLK`, color: 'Black', colorHex: '#000000', size: 'M', pricePaise: 299_900, mrpPaise: 499_900, stock: 12 },
      { sku: `W-${id}-BLU`, color: 'Blue', colorHex: '#0000ff', size: 'L', pricePaise: 319_900, mrpPaise: 499_900, stock: 3, lowStockThreshold: 4 },
    ],
    ...over,
  };
}

export async function auditActions(prisma: PrismaService, entityId: string): Promise<string[]> {
  const rows = await prisma.auditLog.findMany({ where: { entityId }, orderBy: { createdAt: 'asc' }, select: { action: true } });
  return rows.map((r) => r.action);
}
