import type { CategoryNode, HomeSection } from '@rshub/shared';
import { ProductRail } from '@/components/product/product-rail';
import { safeInternalHref } from '../lib/format';
import { BrandStrip } from './brand-strip';
import { CategoryTiles } from './category-tiles';
import { FlashSale } from './flash-sale';
import { HeroCarousel } from './hero-carousel';
import { RecentlyViewedRail, RecommendedRail } from './personal-rails';
import { PromoStrip } from './promo-strip';

/** Renders one CMS homepage section by type. Sections without data render nothing. */
export function HomeSectionView({ section, fallbackCategories }: { section: HomeSection; fallbackCategories: CategoryNode[] }) {
  const viewAll = safeInternalHref(section.viewAllUrl);
  switch (section.type) {
    case 'HERO_BANNERS':
      return <HeroCarousel banners={section.banners ?? []} title={section.title} />;
    case 'FEATURED_CATEGORIES': {
      const cats = section.categories?.length ? section.categories : fallbackCategories.map(({ id, name, slug, imageUrl }) => ({ id, name, slug, imageUrl }));
      return <CategoryTiles title={section.title} subtitle={section.subtitle} categories={cats} viewAllHref={viewAll ?? '/categories'} />;
    }
    case 'FLASH_SALE':
      return <FlashSale section={section} />;
    case 'DEALS':
    case 'BEST_SELLERS':
    case 'TRENDING':
    case 'NEW_ARRIVALS':
    case 'PRODUCT_LIST':
      return <ProductRail title={section.title} subtitle={section.subtitle} products={section.products ?? []} viewAllHref={viewAll} />;
    case 'TOP_BRANDS':
      return <BrandStrip title={section.title} subtitle={section.subtitle} brands={section.brands ?? []} viewAllHref={viewAll} />;
    case 'PROMO_STRIP':
      return <PromoStrip title={section.title} banners={section.banners ?? []} />;
    case 'RECOMMENDED':
      return <RecommendedRail title={section.title} subtitle={section.subtitle} viewAllUrl={section.viewAllUrl} />;
    case 'RECENTLY_VIEWED':
      return <RecentlyViewedRail title={section.title} subtitle={section.subtitle} />;
    default:
      return null;
  }
}
