import type { ProductDetail } from '@rshub/shared';

/** schema.org Product for a product page (offers in INR, availability, aggregateRating). */
export function productJsonLd(p: ProductDetail, url: string): Record<string, unknown> {
  const variants = p.variants.length ? p.variants : [];
  const prices = variants.map((v) => v.pricePaise).filter((n) => n > 0);
  const low = prices.length ? Math.min(...prices) : p.pricePaise;
  const high = prices.length ? Math.max(...prices) : p.pricePaise;
  const inStock = variants.length ? variants.some((v) => v.inStock) : p.inStock;
  const defaultVariant = variants.find((v) => v.id === p.defaultVariantId) ?? variants[0];
  const availability = inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock';
  const rupees = (paise: number) => (paise / 100).toFixed(2);
  const offers =
    low !== high
      ? { '@type': 'AggregateOffer', priceCurrency: 'INR', lowPrice: rupees(low), highPrice: rupees(high), offerCount: variants.length, availability, url }
      : {
          '@type': 'Offer',
          priceCurrency: 'INR',
          price: rupees(low),
          availability,
          url,
          itemCondition: 'https://schema.org/NewCondition',
          seller: { '@type': 'Organization', name: p.seller.storeName },
        };
  const images = p.images.map((i) => i.url);
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.title,
    description: (p.metaDescription ?? p.description ?? '').slice(0, 5000),
    image: images.length ? images : p.imageUrl ? [p.imageUrl] : undefined,
    sku: defaultVariant?.sku,
    ...(p.brand ? { brand: { '@type': 'Brand', name: p.brand.name } } : {}),
    category: p.category.name,
    countryOfOrigin: p.countryOfOrigin || undefined,
    offers,
    ...(p.ratingCount > 0
      ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.ratingAvg.toFixed(1), reviewCount: p.ratingCount, bestRating: 5, worstRating: 1 } }
      : {}),
  };
}

/** JSON for a <script type="application/ld+json"> with `<` escaped (prevents breaking out of the tag). */
export function jsonLdString(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
