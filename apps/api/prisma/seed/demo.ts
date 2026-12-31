/**
 * Demo marketplace seeder (idempotent). Creates sellers, customers, brands, ~100 products with real
 * royalty-free photos (downloaded once, re-encoded and stored in RSHUB storage — never hotlinked),
 * banners, homepage sections, coupons, commission rules, realistic past orders and verified reviews.
 * Re-running never duplicates anything: rows are matched by email / slug / code, and orders/reviews
 * are only generated when the demo customer has no orders yet.
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import argon2 from 'argon2';
import sharp from 'sharp';
import {
  computeSettlement,
  DEFAULT_SETTINGS,
  maskSecret,
  priceOrder,
  resolveCommissionRule,
  type CommissionRuleLike,
  type OrderStatus,
} from '@rshub/shared';
import { CryptoService } from '../../src/common/crypto/crypto.service.js';
import { processImage } from '../../src/common/storage/file-validation.js';
import { StorageService } from '../../src/common/storage/storage.service.js';
import { AppConfig } from '../../src/config/app-config.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { recomputeProductDenorm } from '../../src/modules/catalog/product-card.js';
import { formatOrderNumber, istDayKey } from '../../src/modules/checkout/order-number.js';
import { DEMO_BRANDS } from './data/brands.js';
import { CATEGORY_TILES, DEMO_BANNERS, DEMO_SECTIONS, FEATURED_CATEGORY_SLUGS, FLASH_SALE_DAYS, FLASH_SALE_SLUGS } from './data/cms.js';
import { DEMO_CUSTOMER, EXTRA_CUSTOMERS } from './data/customers.js';
import { SIZES, unsplashUrl, type PhotoKey, type PhotoSize } from './data/images.js';
import { DEMO_PRODUCTS } from './data/products/index.js';
import { CATEGORY_COMMISSIONS, DEFAULT_COMMISSION_BPS, DEMO_COUPONS, SELLER_COMMISSIONS } from './data/promotions.js';
import { REVIEW_POOLS } from './data/reviews.js';
import { DEMO_SELLERS } from './data/sellers.js';
import type { SeedCustomer, SeedImageRef, SellerKey } from './data/types.js';
import { Rng } from './lib/rng.js';
import { bookCoverSvg, monogramSvg, placeholderSvg, wordmarkSvg } from './lib/svg.js';

const DAY = 86_400_000;
const daysAgo = (n: number, base = Date.now()) => new Date(base - n * DAY);
const CACHE_DIR = resolve(import.meta.dirname, '.cache');
const DOWNLOAD = process.env.SEED_DOWNLOAD_IMAGES !== 'false';
/** Generous interactive-transaction limits: a hosted DB is ~100 ms per round trip away, not localhost. */
const TX_OPTS = { maxWait: 30_000, timeout: 120_000 };

let storage: StorageService;
const imageMemo = new Map<string, Promise<string>>();
let downloaded = 0;
let placeholders = 0;

async function fetchPhoto(key: PhotoKey, size: PhotoSize): Promise<Buffer | null> {
  const file = resolve(CACHE_DIR, `${key}-${size.width}x${size.height}.jpg`);
  if (existsSync(file)) return readFile(file);
  if (!DOWNLOAD) return null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(unsplashUrl(key, size), {
        headers: { accept: 'image/jpeg,image/png;q=0.9' },
        signal: AbortSignal.timeout(45_000),
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        await writeFile(file, buf);
        downloaded++;
        return buf;
      }
    } catch {
      /* retry */
    }
  }
  return null;
}

/** Royalty-free photo → RSHUB storage URL (memoised per photo+size). */
function photo(key: PhotoKey, size: PhotoSize, label: string): Promise<string> {
  const id = `${key}:${size.width}x${size.height}`;
  let p = imageMemo.get(id);
  if (!p) {
    p = (async () => {
      const raw = await fetchPhoto(key, size);
      let body: Buffer;
      try {
        if (!raw) throw new Error('no photo');
        body = (await processImage(raw, { maxDimension: Math.max(size.width, size.height), quality: 82 })).buffer;
      } catch {
        placeholders++;
        body = await sharp(Buffer.from(placeholderSvg({ label, width: size.width, height: size.height }))).webp({ quality: 80 }).toBuffer();
      }
      const stored = await storage.put(`seed/${key}-${size.width}x${size.height}.webp`, body, 'image/webp', 'public');
      return stored.url!;
    })();
    imageMemo.set(id, p);
  }
  return p;
}

/** Generated SVG artwork (brand wordmarks, store monograms, book covers) → WebP in storage. */
async function svgImage(name: string, svg: string): Promise<string> {
  const body = await sharp(Buffer.from(svg)).webp({ quality: 90 }).toBuffer();
  return (await storage.put(`seed/${name}.webp`, body, 'image/webp', 'public')).url!;
}

async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<unknown>): Promise<void> {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]!);
    }),
  );
}

function imageRefLabel(ref: SeedImageRef): string {
  return typeof ref === 'string' ? ref : ref.title;
}

export async function seedDemo(prisma: PrismaClient, categoryIds: Map<string, string>): Promise<void> {
  const config = new AppConfig();
  storage = new StorageService(config);
  const crypto = new CryptoService(config);
  await mkdir(CACHE_DIR, { recursive: true });
  const rng = new Rng('rshub-demo-v1');
  const password = process.env.SEED_DEMO_PASSWORD || 'Demo@12345';
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
  const roles = Object.fromEntries((await prisma.role.findMany()).map((r) => [r.key, r.id]));

  // ── 1. prefetch every photo in parallel (cached on disk after the first run) ──────────────
  const t0 = Date.now();
  const jobs: { key: PhotoKey; size: PhotoSize; label: string }[] = [];
  for (const p of DEMO_PRODUCTS) for (const ref of p.images) if (typeof ref === 'string') jobs.push({ key: ref, size: SIZES.product, label: p.title });
  for (const b of DEMO_BANNERS) {
    jobs.push({ key: b.photo, size: b.placement === 'HOME_HERO' ? SIZES.heroDesktop : SIZES.strip, label: b.title });
    jobs.push({ key: b.photo, size: b.placement === 'HOME_HERO' ? SIZES.heroMobile : SIZES.stripMobile, label: b.title });
  }
  for (const [slug, key] of Object.entries(CATEGORY_TILES)) jobs.push({ key, size: SIZES.category, label: slug });
  for (const s of DEMO_SELLERS) jobs.push({ key: s.banner, size: SIZES.storeBanner, label: s.storeName });
  await pool(jobs, 8, (j) => photo(j.key, j.size, j.label));
  console.log(`  images: ${imageMemo.size} stored (${downloaded} downloaded, ${placeholders} placeholders) in ${Math.round((Date.now() - t0) / 1000)}s`);

  // ── 2. sellers ────────────────────────────────────────────────────────────────────────────
  const sellerIds = {} as Record<SellerKey, string>;
  const sellerState = {} as Record<string, string>;
  for (const s of DEMO_SELLERS) {
    const user = await prisma.user.upsert({
      where: { email: s.email },
      create: {
        email: s.email, name: s.ownerName, phone: s.ownerPhone, passwordHash,
        emailVerifiedAt: daysAgo(s.joinedDaysAgo), phoneVerifiedAt: daysAgo(s.joinedDaysAgo), createdAt: daysAgo(s.joinedDaysAgo + 5),
      },
      update: {},
    });
    for (const key of ['CUSTOMER', 'SELLER']) {
      if (roles[key]) await prisma.userRole.upsert({ where: { userId_roleId: { userId: user.id, roleId: roles[key]! } }, create: { userId: user.id, roleId: roles[key]! }, update: {} });
    }
    const existing = await prisma.seller.findUnique({ where: { userId: user.id } });
    const seller =
      existing ??
      (await prisma.seller.create({
        data: {
          userId: user.id, storeName: s.storeName, slug: s.slug, legalName: s.legalName, businessType: s.businessType,
          gstin: s.gstin, panEncrypted: crypto.encrypt(s.pan), panMasked: maskSecret(s.pan),
          email: s.email, phone: s.phone, supportEmail: s.supportEmail, supportPhone: s.phone,
          description: s.description, returnPolicy: s.returnPolicy,
          logoUrl: await svgImage(`store-${s.slug}-logo`, monogramSvg({ name: s.storeName, color: s.color, accent: s.accent })),
          bannerUrl: await photo(s.banner, SIZES.storeBanner, s.storeName),
          pickupLine1: s.pickup.line1, pickupLine2: s.pickup.line2 ?? null, pickupCity: s.pickup.city, pickupState: s.pickup.state, pickupPincode: s.pickup.pincode,
          bankAccountHolder: s.bank.holder, bankAccountEncrypted: crypto.encrypt(s.bank.account), bankAccountMasked: maskSecret(s.bank.account),
          bankIfsc: s.bank.ifsc, bankName: s.bank.name,
          status: 'APPROVED', approvedAt: daysAgo(s.joinedDaysAgo), createdAt: daysAgo(s.joinedDaysAgo + 3),
        },
      }));
    sellerIds[s.key] = seller.id;
    sellerState[seller.id] = seller.pickupState;
  }
  console.log(`  sellers: ${DEMO_SELLERS.length}`);

  // ── 3. customers ──────────────────────────────────────────────────────────────────────────
  const customers: { seed: SeedCustomer; id: string; addressId: string }[] = [];
  for (const c of [DEMO_CUSTOMER, ...EXTRA_CUSTOMERS]) {
    const user = await prisma.user.upsert({
      where: { email: c.email },
      create: { email: c.email, name: c.name, phone: c.phone, passwordHash, emailVerifiedAt: daysAgo(c.joinedDaysAgo), phoneVerifiedAt: daysAgo(c.joinedDaysAgo), createdAt: daysAgo(c.joinedDaysAgo) },
      update: {},
    });
    if (roles.CUSTOMER) await prisma.userRole.upsert({ where: { userId_roleId: { userId: user.id, roleId: roles.CUSTOMER } }, create: { userId: user.id, roleId: roles.CUSTOMER }, update: {} });
    let addr = await prisma.address.findFirst({ where: { userId: user.id, deletedAt: null }, orderBy: { createdAt: 'asc' } });
    if (!addr) {
      for (const [i, a] of c.addresses.entries()) {
        const created = await prisma.address.create({
          data: { userId: user.id, name: a.name, phone: a.phone, line1: a.line1, line2: a.line2 ?? null, landmark: a.landmark ?? null, city: a.city, state: a.state, pincode: a.pincode, type: a.type, isDefault: i === 0 },
        });
        if (i === 0) addr = created;
      }
    }
    customers.push({ seed: c, id: user.id, addressId: addr!.id });
  }
  console.log(`  customers: ${customers.length} (login: ${DEMO_CUSTOMER.email})`);

  // ── 4. brands ─────────────────────────────────────────────────────────────────────────────
  const brandIds: Record<string, string> = {};
  for (const b of DEMO_BRANDS) {
    const existing = await prisma.brand.findUnique({ where: { slug: b.slug } });
    const brand =
      existing ??
      (await prisma.brand.create({
        data: {
          name: b.name, slug: b.slug, description: b.description, isFeatured: b.isFeatured, isActive: true,
          logoUrl: await svgImage(`brand-${b.slug}`, wordmarkSvg({ name: b.name, color: b.color, accent: b.accent, tagline: b.tagline })),
        },
      }));
    brandIds[b.slug] = brand.id;
  }
  console.log(`  brands: ${DEMO_BRANDS.length}`);

  // ── 5. products ───────────────────────────────────────────────────────────────────────────
  const categories = await prisma.category.findMany({ select: { id: true, slug: true, gstRateBps: true, hsnCode: true, path: true } });
  const catBySlug = new Map(categories.map((c) => [c.slug, c]));
  let created = 0;
  for (const [index, p] of DEMO_PRODUCTS.entries()) {
    if (await prisma.product.findUnique({ where: { slug: p.slug }, select: { id: true } })) continue;
    const cat = catBySlug.get(p.category) ?? (categoryIds.get(p.category) ? { id: categoryIds.get(p.category)!, gstRateBps: 1800, hsnCode: '9999' } : null);
    if (!cat) throw new Error(`Unknown category "${p.category}" for ${p.slug}`);
    const sellerId = sellerIds[p.seller];
    const brandId = brandIds[p.brand] ?? null;
    const imageUrls: string[] = [];
    for (const [i, ref] of p.images.entries()) {
      imageUrls.push(
        typeof ref === 'string'
          ? await photo(ref, SIZES.product, p.title)
          : await svgImage(`book-${p.slug}-${i}`, bookCoverSvg({ title: ref.title, subtitle: ref.subtitle, author: ref.author, publisher: 'RSHUB Books', color: ref.color, accent: ref.accent })),
      );
    }
    const publishedAt = daysAgo(2 + ((index * 7) % 88) + rng.next());
    await prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          sellerId, categoryId: cat.id, brandId, title: p.title, slug: p.slug, description: p.description,
          highlights: p.highlights, specifications: p.specifications as never, status: 'ACTIVE',
          hsnCode: cat.hsnCode ?? '9999', gstRateBps: cat.gstRateBps,
          countryOfOrigin: p.countryOfOrigin ?? 'India', manufacturerDetails: p.manufacturerDetails ?? null, warranty: p.warranty ?? null,
          isCodAvailable: p.isCodAvailable ?? true, isReturnable: p.isReturnable ?? true, returnWindowDays: p.returnWindowDays ?? 7,
          tags: p.tags, searchKeywords: p.searchKeywords, isFeatured: p.isFeatured ?? false,
          metaTitle: p.title.slice(0, 70), metaDescription: p.description.replace(/\s+/g, ' ').slice(0, 165),
          publishedAt, createdAt: publishedAt,
          images: { create: imageUrls.map((url, position) => ({ url, alt: `${p.title}${position ? ` — image ${position + 1}` : ''}`, position })) },
        },
      });
      for (const [position, v] of p.variants.entries()) {
        const variant = await tx.productVariant.create({
          data: {
            productId: product.id, sku: v.sku, title: v.title ?? null, color: v.color ?? null, colorHex: v.colorHex ?? null, size: v.size ?? null,
            attributes: (v.attributes ?? {}) as never, pricePaise: v.pricePaise, mrpPaise: Math.max(v.mrpPaise, v.pricePaise),
            weightGrams: v.weightGrams, isDefault: position === 0, position,
            inventory: { create: { stock: v.stock, lowStockThreshold: p.lowStockThreshold ?? 5 } },
          },
        });
        await tx.inventoryLog.create({ data: { variantId: variant.id, delta: v.stock, stockAfter: v.stock, reason: 'INITIAL', note: 'Demo seed' } });
      }
      await recomputeProductDenorm(tx as never, product.id);
    }, TX_OPTS);
    created++;
  }
  console.log(`  products: ${created} created (${DEMO_PRODUCTS.length} in catalogue)`);

  // ── 6. category tiles, banners, homepage ─────────────────────────────────────────────────
  for (const [slug, key] of Object.entries(CATEGORY_TILES)) {
    const c = catBySlug.get(slug);
    if (c) await prisma.category.updateMany({ where: { id: c.id, imageUrl: null }, data: { imageUrl: await photo(key, SIZES.category, slug) } });
  }
  if ((await prisma.banner.count()) === 0) {
    for (const [position, b] of DEMO_BANNERS.entries()) {
      const hero = b.placement === 'HOME_HERO';
      await prisma.banner.create({
        data: {
          title: b.title, subtitle: b.subtitle, ctaLabel: b.ctaLabel, linkUrl: b.linkUrl, bgColor: b.bgColor, placement: b.placement, position, isActive: true,
          imageUrl: await photo(b.photo, hero ? SIZES.heroDesktop : SIZES.strip, b.title),
          mobileImageUrl: await photo(b.photo, hero ? SIZES.heroMobile : SIZES.stripMobile, b.title),
        },
      });
    }
  }
  if ((await prisma.homepageSection.count()) === 0) {
    const flashIds = (await prisma.product.findMany({ where: { slug: { in: [...FLASH_SALE_SLUGS] } }, select: { id: true, slug: true } }))
      .sort((a, b) => FLASH_SALE_SLUGS.indexOf(a.slug as never) - FLASH_SALE_SLUGS.indexOf(b.slug as never))
      .map((p) => p.id);
    const featuredCategoryIds = FEATURED_CATEGORY_SLUGS.map((s) => catBySlug.get(s)?.id).filter((id): id is string => !!id);
    for (const [position, s] of DEMO_SECTIONS.entries()) {
      const cfg: Record<string, unknown> = { ...s.config };
      if (s.type === 'FLASH_SALE') Object.assign(cfg, { productIds: flashIds, endsAt: new Date(Date.now() + FLASH_SALE_DAYS * DAY).toISOString() });
      if (s.type === 'FEATURED_CATEGORIES') cfg.categoryIds = featuredCategoryIds;
      await prisma.homepageSection.create({ data: { type: s.type, title: s.title, subtitle: s.subtitle ?? null, position, isActive: true, config: cfg as never } });
    }
  } else {
    // keep the flash sale running on re-seed
    const flash = await prisma.homepageSection.findFirst({ where: { type: 'FLASH_SALE' } });
    const cfg = (flash?.config ?? {}) as Record<string, unknown>;
    if (flash && (!cfg.endsAt || new Date(String(cfg.endsAt)) < new Date())) {
      await prisma.homepageSection.update({ where: { id: flash.id }, data: { config: { ...cfg, endsAt: new Date(Date.now() + FLASH_SALE_DAYS * DAY).toISOString() } as never } });
    }
  }
  console.log(`  cms: ${await prisma.banner.count()} banners, ${await prisma.homepageSection.count()} homepage sections`);

  // ── 7. coupons & commission rules ────────────────────────────────────────────────────────
  for (const c of DEMO_COUPONS) {
    const endsAt = c.validForDays ? new Date(Date.now() + c.validForDays * DAY) : null;
    const existing = await prisma.coupon.findUnique({ where: { code: c.code } });
    if (!existing) {
      await prisma.coupon.create({
        data: {
          code: c.code, description: c.description, type: c.type, value: c.value, maxDiscountPaise: c.maxDiscountPaise, minOrderPaise: c.minOrderPaise,
          usagePerUser: c.usagePerUser, usageLimit: c.usageLimit, firstOrderOnly: c.firstOrderOnly, startsAt: daysAgo(1), endsAt,
          sellerId: c.seller ? sellerIds[c.seller] : null, isActive: true,
        },
      });
    } else if (existing.endsAt && existing.endsAt < new Date() && endsAt) {
      await prisma.coupon.update({ where: { id: existing.id }, data: { endsAt } });
    }
  }
  const ensureRule = async (data: { scope: 'DEFAULT' | 'CATEGORY' | 'SELLER'; rateBps: number; note: string; categoryId?: string; sellerId?: string }) => {
    const found = await prisma.commissionRule.findFirst({ where: { scope: data.scope, categoryId: data.categoryId ?? null, sellerId: data.sellerId ?? null, isActive: true } });
    if (!found) await prisma.commissionRule.create({ data: { ...data, fixedFeePaise: 0, isActive: true } });
  };
  await ensureRule({ scope: 'DEFAULT', rateBps: DEFAULT_COMMISSION_BPS, note: 'Platform default commission' });
  for (const r of CATEGORY_COMMISSIONS) {
    const c = catBySlug.get(r.category);
    if (c) await ensureRule({ scope: 'CATEGORY', rateBps: r.rateBps, note: r.note, categoryId: c.id });
  }
  for (const r of SELLER_COMMISSIONS) await ensureRule({ scope: 'SELLER', rateBps: r.rateBps, note: r.note, sellerId: sellerIds[r.seller] });
  console.log(`  coupons: ${DEMO_COUPONS.length}, commission rules: ${await prisma.commissionRule.count()}`);

  // ── 8. past orders + verified reviews (only once) ────────────────────────────────────────
  const demoUser = customers[0]!;
  if ((await prisma.order.count({ where: { userId: demoUser.id } })) > 0) {
    console.log('  orders: already seeded — skipped');
    return;
  }
  const rules = (await prisma.commissionRule.findMany({ where: { isActive: true } })) as unknown as CommissionRuleLike[];
  const products = await prisma.product.findMany({
    where: { status: 'ACTIVE', slug: { in: DEMO_PRODUCTS.map((p) => p.slug) } },
    include: {
      images: { orderBy: { position: 'asc' }, take: 1 },
      category: { select: { id: true, path: true } },
      variants: { where: { isActive: true }, include: { inventory: true }, orderBy: { position: 'asc' } },
    },
  });
  const reviewGroupBySlug = new Map(DEMO_PRODUCTS.map((p) => [p.slug, p.review]));
  const pricing = {
    freeShippingThresholdPaise: DEFAULT_SETTINGS['shipping.freeThresholdPaise'],
    shippingFeePaise: DEFAULT_SETTINGS['shipping.feePaise'],
    codFeePaise: DEFAULT_SETTINGS['payment.codFeePaise'],
    codEnabled: true,
    codMaxOrderPaise: DEFAULT_SETTINGS['payment.codMaxOrderPaise'],
  };
  const seqByDay = new Map<string, number>();
  let orders = 0;
  let reviews = 0;

  const plans: { c: (typeof customers)[number]; age: number }[] = [];
  for (const c of customers) {
    const n = c === demoUser ? 6 : rng.int(2, 5);
    for (let i = 0; i < n; i++) plans.push({ c, age: rng.int(1, 58) });
  }
  plans.sort((a, b) => b.age - a.age);

  for (const { c, age } of plans) {
    const placedAt = new Date(daysAgo(age).getTime() + rng.int(9, 21) * 3_600_000 - 12 * 3_600_000);
    const picks = rng.sample(products.filter((p) => p.variants.some((v) => (v.inventory?.stock ?? 0) >= 3)), rng.int(1, 3));
    if (picks.length === 0) continue;
    const status: OrderStatus =
      age > 10 ? (rng.chance(0.88) ? 'DELIVERED' : 'CANCELLED')
      : age > 4 ? rng.weighted([['DELIVERED', 6], ['SHIPPED', 3], ['CANCELLED', 1]] as const)
      : rng.weighted([['CONFIRMED', 2], ['PROCESSING', 2], ['PACKED', 1], ['SHIPPED', 2]] as const);
    const method = status === 'CANCELLED' || rng.chance(0.4) ? 'COD' : 'RAZORPAY';
    const address = await prisma.address.findUniqueOrThrow({ where: { id: c.addressId } });
    const lines = picks.map((p) => {
      const v = p.variants.find((x) => (x.inventory?.stock ?? 0) >= 3)!;
      return { p, v, quantity: rng.chance(0.8) ? 1 : 2 };
    });
    const priced = priceOrder({
      lines: lines.map(({ p, v, quantity }) => ({
        key: v.id, unitPricePaise: v.pricePaise, unitMrpPaise: v.mrpPaise, quantity, gstRateBps: p.gstRateBps,
        sellerId: p.sellerId, sellerStateCode: sellerState[p.sellerId] ?? 'MH', categoryPath: p.category.path ? p.category.path.split('/') : [p.categoryId], isCodAvailable: p.isCodAvailable,
      })),
      settings: pricing,
      deliveryStateCode: address.state,
      paymentMethod: method,
    });
    const dayKey = istDayKey(placedAt);
    const seq = (seqByDay.get(dayKey) ?? 0) + 1;
    seqByDay.set(dayKey, seq);
    const orderNumber = formatOrderNumber(dayKey, seq);
    const steps: OrderStatus[] = ['CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'];
    const reached = status === 'CANCELLED' ? 0 : steps.indexOf(status);
    const stepAt = (i: number) => new Date(placedAt.getTime() + [0, 4, 22, 30, 70, 76][i]! * 3_600_000);
    const deliveredAt = status === 'DELIVERED' ? stepAt(5) : null;
    const paid = method === 'RAZORPAY' || status === 'DELIVERED';

    await prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          orderNumber, userId: c.id, status, paymentMethod: method, paymentStatus: status === 'CANCELLED' ? 'PENDING' : paid ? 'CAPTURED' : 'PENDING',
          idempotencyKey: `seed-${orderNumber}`,
          shippingAddress: { name: address.name, phone: address.phone, line1: address.line1, line2: address.line2, landmark: address.landmark, city: address.city, state: address.state, pincode: address.pincode, type: address.type, country: 'IN' },
          deliveryState: address.state,
          itemsMrpPaise: priced.summary.itemsMrpPaise, itemsTotalPaise: priced.summary.itemsTotalPaise, productDiscountPaise: priced.summary.productDiscountPaise,
          couponDiscountPaise: 0, shippingPaise: priced.summary.shippingPaise, codFeePaise: priced.summary.codFeePaise,
          taxIncludedPaise: priced.summary.taxIncludedPaise, totalPaise: priced.summary.totalPaise,
          placedAt, confirmedAt: placedAt, deliveredAt, createdAt: placedAt,
          cancelledAt: status === 'CANCELLED' ? new Date(placedAt.getTime() + 2 * 3_600_000) : null,
          cancelReason: status === 'CANCELLED' ? 'Ordered by mistake' : null,
        },
      });
      const bySeller = new Map<string, typeof lines>();
      for (const l of lines) bySeller.set(l.p.sellerId, [...(bySeller.get(l.p.sellerId) ?? []), l]);
      for (const [sellerId, sellerLines] of bySeller) {
        const shipped = reached >= 3;
        const shipment = await tx.shipment.create({
          data: {
            orderId: order.id, sellerId, status, provider: 'MANUAL',
            courierName: shipped ? rng.pick(['Delhivery', 'Blue Dart', 'Ekart', 'DTDC', 'XpressBees']) : null,
            awbCode: shipped ? `DEMO${orderNumber.slice(2)}${sellerId.slice(-4).toUpperCase()}` : null,
            packedAt: reached >= 2 ? stepAt(2) : null, shippedAt: shipped ? stepAt(3) : null, deliveredAt,
            cancelledAt: status === 'CANCELLED' ? order.cancelledAt : null, createdAt: placedAt,
            expectedDeliveryAt: new Date(placedAt.getTime() + 4 * DAY),
          },
        });
        const events: { s: OrderStatus; at: Date; d: string; loc: string | null }[] = [];
        if (status === 'CANCELLED') events.push({ s: 'CANCELLED', at: order.cancelledAt!, d: 'Cancelled: Ordered by mistake', loc: null });
        else for (let i = 0; i <= reached; i++) events.push({ s: steps[i]!, at: stepAt(i), d: ['Order confirmed', 'Processing', 'Packed', 'Shipped', 'Out for delivery', 'Delivered'][i]!, loc: i >= 3 ? address.city : null });
        for (const e of events) await tx.trackingEvent.create({ data: { shipmentId: shipment.id, status: e.s, description: e.d, location: e.loc, source: 'SYSTEM', occurredAt: e.at, createdAt: e.at } });

        for (const { p, v, quantity } of sellerLines) {
          const pl = priced.lines.find((x) => x.key === v.id)!;
          const returnWindowEndsAt = deliveredAt && p.isReturnable ? new Date(deliveredAt.getTime() + p.returnWindowDays * DAY) : null;
          const item = await tx.orderItem.create({
            data: {
              orderId: order.id, shipmentId: shipment.id, productId: p.id, variantId: v.id, sellerId, title: p.title,
              variantTitle: v.title ?? ([v.color, v.size].filter(Boolean).join(' / ') || null), imageUrl: p.images[0]?.url ?? null,
              sku: v.sku, categoryId: p.categoryId, quantity, unitPricePaise: v.pricePaise, unitMrpPaise: v.mrpPaise,
              lineTotalPaise: pl.lineTotalPaise, couponDiscountPaise: 0, netPaise: pl.netPaise, taxablePaise: pl.gst.taxablePaise,
              gstRateBps: p.gstRateBps, cgstPaise: pl.gst.cgstPaise, sgstPaise: pl.gst.sgstPaise, igstPaise: pl.gst.igstPaise, hsnCode: p.hsnCode,
              status, isReturnable: p.isReturnable, returnWindowDays: p.returnWindowDays, returnWindowEndsAt, deliveredAt,
              cancelledAt: status === 'CANCELLED' ? order.cancelledAt : null, cancelReason: status === 'CANCELLED' ? 'Ordered by mistake' : null, createdAt: placedAt,
            },
          });
          if (status === 'CANCELLED') continue;
          const rows = await tx.$queryRaw<{ stock: number }[]>`UPDATE "Inventory" SET "stock" = "stock" - ${quantity} WHERE "variantId" = ${v.id} AND "stock" >= ${quantity} RETURNING "stock"`;
          if (rows[0]) {
            await tx.inventoryLog.create({ data: { variantId: v.id, delta: -quantity, stockAfter: rows[0].stock, reason: 'ORDER', referenceId: order.id, createdAt: placedAt } });
            if (v.inventory) v.inventory.stock = rows[0].stock;
          }
          await tx.product.update({ where: { id: p.id }, data: { soldCount: { increment: quantity } } });
          const rule = resolveCommissionRule(rules, sellerId, p.category.path ? p.category.path.split('/') : [p.categoryId]);
          const st = computeSettlement({
            lineTotalPaise: pl.lineTotalPaise, taxablePaise: pl.gst.taxablePaise, rateBps: rule?.rateBps ?? DEFAULT_COMMISSION_BPS, fixedFeePaise: rule?.fixedFeePaise ?? 0,
            commissionGstRateBps: DEFAULT_SETTINGS['tax.commissionGstRateBps'], tcsRateBps: DEFAULT_SETTINGS['tax.tcsRateBps'], tdsRateBps: DEFAULT_SETTINGS['tax.tdsRateBps'],
          });
          const eligibleAt = deliveredAt ? (returnWindowEndsAt ?? deliveredAt) : null;
          await tx.commission.create({
            data: {
              orderItemId: item.id, sellerId, ruleId: rule?.id || null, rateBps: rule?.rateBps ?? DEFAULT_COMMISSION_BPS, grossPaise: st.grossPaise, commissionPaise: st.commissionPaise,
              fixedFeePaise: st.fixedFeePaise, gstOnFeesPaise: st.gstOnFeesPaise, tcsPaise: st.tcsPaise, tdsPaise: st.tdsPaise, netPayablePaise: st.netPayablePaise,
              status: eligibleAt && eligibleAt < new Date() ? 'ELIGIBLE' : 'PENDING', eligibleAt, createdAt: placedAt,
            },
          });
          if (status === 'DELIVERED' && rng.chance(0.7)) {
            const has = await tx.review.findUnique({ where: { productId_userId: { productId: p.id, userId: c.id } } });
            if (!has) {
              const rating = rng.weighted([[5, 46], [4, 34], [3, 12], [2, 5], [1, 3]] as const);
              const poolKey = reviewGroupBySlug.get(p.slug) ?? 'electronics';
              const reviewPool = REVIEW_POOLS[poolKey];
              const text = rng.pick(rating >= 4 ? reviewPool.positive : rating === 3 ? reviewPool.mixed : reviewPool.negative);
              const at = new Date(deliveredAt!.getTime() + rng.int(1, 6) * DAY);
              await tx.review.create({
                data: { productId: p.id, userId: c.id, orderItemId: item.id, rating, title: text.title, body: text.body, status: 'APPROVED', moderatedAt: at, createdAt: at < new Date() ? at : new Date() },
              });
              reviews++;
            }
          }
        }
      }
      if (paid && status !== 'CANCELLED') {
        await tx.payment.create({
          data: {
            orderId: order.id, provider: method, status: 'CAPTURED', amountPaise: priced.summary.totalPaise,
            providerOrderId: method === 'RAZORPAY' ? `order_demo${orderNumber.slice(2)}` : null,
            providerPaymentId: method === 'RAZORPAY' ? `pay_demo${orderNumber.slice(2)}` : null,
            method: method === 'RAZORPAY' ? rng.pick(['upi', 'upi', 'card', 'netbanking']) : 'cod',
            capturedAt: method === 'RAZORPAY' ? placedAt : deliveredAt, createdAt: placedAt,
          },
        });
      } else {
        await tx.payment.create({ data: { orderId: order.id, provider: method, status: 'PENDING', amountPaise: priced.summary.totalPaise, method: 'cod', createdAt: placedAt } });
      }
    }, TX_OPTS);
    orders++;
  }
  for (const [day, last] of seqByDay) {
    const cur = await prisma.orderSequence.findUnique({ where: { day } });
    if (!cur || cur.next <= last) await prisma.orderSequence.upsert({ where: { day }, create: { day, next: last + 1 }, update: { next: last + 1 } });
  }
  // ratings from approved reviews
  await prisma.$executeRaw`
    UPDATE "Product" p SET "ratingAvg" = r.avg, "ratingCount" = r.cnt
    FROM (SELECT "productId", AVG("rating")::float AS avg, COUNT(*)::int AS cnt FROM "Review" WHERE "status" = 'APPROVED' GROUP BY "productId") r
    WHERE p."id" = r."productId"`;
  await prisma.$executeRaw`
    UPDATE "Seller" s SET "ratingAvg" = r.avg
    FROM (SELECT p."sellerId", AVG(rv."rating")::float AS avg FROM "Review" rv JOIN "Product" p ON p."id" = rv."productId" WHERE rv."status" = 'APPROVED' GROUP BY p."sellerId") r
    WHERE s."id" = r."sellerId"`;
  // product totals after stock changes
  for (const p of products) await recomputeProductDenorm(prisma as never, p.id);
  console.log(`  orders: ${orders} sample orders, ${reviews} verified reviews`);
  console.log(`  demo logins (password "${password}"): ${DEMO_CUSTOMER.email}, ${DEMO_SELLERS.map((s) => s.email).join(', ')}`);
}
