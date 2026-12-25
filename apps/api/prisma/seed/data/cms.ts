import type { PhotoKey } from './images.js';

/**
 * Homepage CMS content. Links assume the storefront routes /c/:categorySlug, /search?…, /brands/:slug
 * and /p/:productSlug; admins can edit every banner and section in Admin → CMS.
 */
export interface SeedBanner {
  key: string;
  placement: 'HOME_HERO' | 'HOME_STRIP';
  title: string;
  subtitle: string;
  ctaLabel: string;
  linkUrl: string;
  photo: PhotoKey;
  bgColor: string;
}

export const DEMO_BANNERS: SeedBanner[] = [
  {
    key: 'hero-festive-sale',
    placement: 'HOME_HERO',
    title: 'The Big Festive Sale',
    subtitle: 'Up to 60% off on fashion, home and electronics from trusted Indian sellers.',
    ctaLabel: 'Shop the sale',
    linkUrl: '/search?sort=discount',
    photo: 'life-shopping-woman',
    bgColor: '#FF7A1A',
  },
  {
    key: 'hero-smartphones',
    placement: 'HOME_HERO',
    title: '5G smartphones from ₹9,499',
    subtitle: 'Voltix, Orbiq and Krytos phones with fast delivery and 7-day easy returns.',
    ctaLabel: 'Explore mobiles',
    linkUrl: '/c/mobiles',
    photo: 'phone-hand-neon',
    bgColor: '#1E4DD8',
  },
  {
    key: 'hero-fashion',
    placement: 'HOME_HERO',
    title: 'New season, new you',
    subtitle: 'Everyday essentials, ethnic wear and accessories for the whole family.',
    ctaLabel: 'Shop fashion',
    linkUrl: '/c/fashion',
    photo: 'life-clothes-rack',
    bgColor: '#7C3AED',
  },
  {
    key: 'hero-home',
    placement: 'HOME_HERO',
    title: 'Make home happier',
    subtitle: 'Sofas, study tables, cookware and linen. Free delivery on orders above ₹499.',
    ctaLabel: 'Shop home',
    linkUrl: '/c/home-and-kitchen',
    photo: 'living-room-loft',
    bgColor: '#12A150',
  },
  {
    key: 'strip-free-delivery',
    placement: 'HOME_STRIP',
    title: 'Free delivery on orders above ₹499',
    subtitle: 'Cash on Delivery available on most products. Easy 7-day returns.',
    ctaLabel: 'Start shopping',
    linkUrl: '/search?sort=popular',
    photo: 'life-shopping-bags',
    bgColor: '#0A1633',
  },
  {
    key: 'strip-welcome10',
    placement: 'HOME_STRIP',
    title: 'New to RSHUB? Get 10% off your first order',
    subtitle: 'Use code WELCOME10 at checkout (up to ₹200 off).',
    ctaLabel: 'Claim offer',
    linkUrl: '/search?sort=newest',
    photo: 'life-sale-colour',
    bgColor: '#FF7A1A',
  },
];

/** Category tile images (Category.imageUrl), set only where an admin has not set one. */
export const CATEGORY_TILES: Record<string, PhotoKey> = {
  mobiles: 'phone-hand-neon',
  electronics: 'desk-gadgets',
  laptops: 'laptop-table-wood',
  computers: 'desk-monitor-setup',
  fashion: 'life-clothes-store',
  'mens-fashion': 'suit-blue-model',
  'womens-fashion': 'dress-red-floral',
  'kids-fashion': 'kids-tees-friends',
  shoes: 'sneakers-white-minimal',
  watches: 'watch-minimal-hand',
  bags: 'backpack-leather',
  jewellery: 'necklace-temple-gold',
  accessories: 'sunglasses-round',
  grocery: 'supermarket-aisle',
  'home-and-kitchen': 'kitchen-lifestyle',
  furniture: 'armchair-yellow-room',
  beauty: 'skincare-stones',
  sports: 'cricket-ball-grass',
  fitness: 'workout-woman',
  books: 'bookshelf-full',
  toys: 'toys-flatlay',
  automotive: 'car-steering',
};

/** Categories shown in the "Shop by category" rail, in order. */
export const FEATURED_CATEGORY_SLUGS = [
  'mobiles', 'laptops', 'electronics', 'mens-fashion', 'womens-fashion', 'shoes',
  'watches', 'home-and-kitchen', 'furniture', 'grocery', 'beauty', 'sports',
] as const;

/** Products in the flash sale (must be in stock). */
export const FLASH_SALE_SLUGS = [
  'echora-buds-air-tws',
  'voltix-fit-pro-smartwatch',
  'urban-loom-mens-cotton-crew-tee',
  'saanjh-banarasi-art-silk-saree',
  'gharcraft-hard-anodised-cookware-set',
  'trailmate-urban-30l-laptop-backpack',
  'fitvana-anti-slip-yoga-mat',
  'roadpal-magnetic-car-phone-mount',
] as const;

export const FLASH_SALE_DAYS = 3;

export type SeedSection =
  | { type: 'HERO_BANNERS' | 'PROMO_STRIP' | 'RECOMMENDED' | 'RECENTLY_VIEWED' | 'TOP_BRANDS'; title: string; subtitle?: string; config: { limit?: number; viewAllUrl?: string } }
  | { type: 'FEATURED_CATEGORIES'; title: string; subtitle?: string; config: { limit?: number } }
  | { type: 'FLASH_SALE'; title: string; subtitle?: string; config: { limit?: number } }
  | { type: 'DEALS' | 'BEST_SELLERS' | 'NEW_ARRIVALS' | 'TRENDING' | 'PRODUCT_LIST'; title: string; subtitle?: string; config: { limit?: number; viewAllUrl?: string; categorySlug?: string } };

/** Homepage layout, top to bottom. Covers every HomeSectionType. */
export const DEMO_SECTIONS: SeedSection[] = [
  { type: 'HERO_BANNERS', title: 'Top offers', config: {} },
  { type: 'FEATURED_CATEGORIES', title: 'Shop by category', config: {} },
  { type: 'FLASH_SALE', title: 'Flash sale', subtitle: 'Limited-time prices. Grab them before the timer runs out!', config: {} },
  { type: 'DEALS', title: 'Deals of the day', subtitle: 'Handpicked offers with 30% off or more', config: { limit: 12, viewAllUrl: '/search?sort=discount' } },
  { type: 'PROMO_STRIP', title: 'Offers for you', config: {} },
  { type: 'BEST_SELLERS', title: 'Best sellers', subtitle: 'What shoppers across India are buying', config: { limit: 12, viewAllUrl: '/search?sort=popular' } },
  { type: 'TOP_BRANDS', title: 'Top brands', config: { limit: 12 } },
  { type: 'PRODUCT_LIST', title: 'Smartphones for every budget', subtitle: '5G phones from ₹9,499', config: { categorySlug: 'mobiles', limit: 8, viewAllUrl: '/c/mobiles' } },
  { type: 'NEW_ARRIVALS', title: 'New arrivals', subtitle: 'Fresh from our sellers this month', config: { limit: 12, viewAllUrl: '/search?sort=newest' } },
  { type: 'TRENDING', title: 'Trending now', config: { limit: 12 } },
  { type: 'PRODUCT_LIST', title: 'Home and kitchen essentials', config: { categorySlug: 'home-and-kitchen', limit: 8, viewAllUrl: '/c/home-and-kitchen' } },
  { type: 'RECOMMENDED', title: 'Recommended for you', config: {} },
  { type: 'RECENTLY_VIEWED', title: 'Recently viewed', config: {} },
];
