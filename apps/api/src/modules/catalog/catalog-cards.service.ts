import { Injectable } from '@nestjs/common';
import type { ProductCard } from '@rshub/shared';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { SettingsService } from '../../common/settings/settings.service.js';
import { type CardContext, productCardSelect, publicProductWhere, toProductCard } from './product-card.js';

/** Renders ProductCards for public endpoints (always filtered by publicProductWhere). */
@Injectable()
export class CatalogCardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async context(): Promise<CardContext> {
    return { freeShippingThresholdPaise: Number(await this.settings.get('shipping.freeThresholdPaise')) };
  }

  /** Cards for the given ids, in the given order; non-public / unknown ids are skipped. */
  async byIds(ids: string[]): Promise<ProductCard[]> {
    if (ids.length === 0) return [];
    const [rows, ctx] = await Promise.all([
      this.prisma.product.findMany({ where: { id: { in: ids }, ...publicProductWhere }, select: productCardSelect }),
      this.context(),
    ]);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const out: ProductCard[] = [];
    for (const id of ids) {
      const row = byId.get(id);
      if (row) out.push(toProductCard(row, ctx));
    }
    return out;
  }
}
