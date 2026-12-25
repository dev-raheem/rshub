import { bannerCreateSchema, bannerUpdateSchema, isLive, parseSectionConfig, reorderSchema, zSafeUrl } from './cms-schemas.js';
import { csvCell, toCsv } from './csv.js';

describe('CMS schemas', () => {
  it('accepts only site paths and http(s) URLs for links/images', () => {
    expect(zSafeUrl.safeParse('/deals/diwali').success).toBe(true);
    expect(zSafeUrl.safeParse('https://cdn.rshub.in/b.webp').success).toBe(true);
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', '//evil.example', '/\\evil', 'ftp://x']) {
      expect(zSafeUrl.safeParse(bad).success).toBe(false);
    }
  });

  it('applies banner defaults on create but not on update', () => {
    const created = bannerCreateSchema.parse({ title: 'Sale', imageUrl: '/b.webp' });
    expect(created).toMatchObject({ placement: 'HOME_HERO', isActive: true });
    expect(bannerUpdateSchema.parse({ title: 'New' })).toEqual({ title: 'New' });
    expect(bannerUpdateSchema.safeParse({}).success).toBe(false);
    expect(bannerCreateSchema.safeParse({ title: 'x', imageUrl: '/a', startsAt: '2026-05-02', endsAt: '2026-05-01' }).success).toBe(false);
  });

  it('rejects duplicate ids when reordering', () => {
    expect(reorderSchema.safeParse({ ids: ['a', 'b'] }).success).toBe(true);
    expect(reorderSchema.safeParse({ ids: ['a', 'a'] }).success).toBe(false);
  });

  it('validates section config per type', () => {
    expect(parseSectionConfig('BEST_SELLERS', { limit: 8, categorySlug: 'mobiles' }).ok).toBe(true);
    expect(parseSectionConfig('BEST_SELLERS', { limit: 3 }).ok).toBe(false); // limit 4–24
    expect(parseSectionConfig('BEST_SELLERS', { limit: 25 }).ok).toBe(false);
    expect(parseSectionConfig('HERO_BANNERS', { productIds: ['p1'] }).ok).toBe(false); // strict
    expect(parseSectionConfig('PRODUCT_LIST', {}).ok).toBe(false);
    expect(parseSectionConfig('PRODUCT_LIST', { productIds: ['p1'], categorySlug: 'mobiles' }).ok).toBe(false);
    expect(parseSectionConfig('PRODUCT_LIST', { categorySlug: 'mobiles' }).ok).toBe(true);
    expect(parseSectionConfig('FLASH_SALE', { productIds: ['p1'] }).ok).toBe(false);
    expect(parseSectionConfig('FLASH_SALE', { productIds: ['p1'], endsAt: '2020-01-01T00:00:00Z' }).ok).toBe(false);
    const future = new Date(Date.now() + 3_600_000).toISOString();
    expect(parseSectionConfig('FLASH_SALE', { productIds: ['p1'], endsAt: future })).toEqual({ ok: true, config: { productIds: ['p1'], endsAt: future } });
    expect(parseSectionConfig('TOP_BRANDS', { brandIds: ['b1', 'b2'] }).ok).toBe(true);
    expect(parseSectionConfig('FEATURED_CATEGORIES', { categoryIds: [] }).ok).toBe(false);
    expect(parseSectionConfig('RECOMMENDED', { viewAllUrl: '/for-you' }).ok).toBe(true);
    const bad = parseSectionConfig('DEALS', { viewAllUrl: 'javascript:x' });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.issues[0]!.path).toBe('config.viewAllUrl');
  });

  it('computes schedule liveness', () => {
    const now = new Date('2026-05-01T12:00:00Z');
    expect(isLive({ isActive: true, startsAt: null, endsAt: null }, now)).toBe(true);
    expect(isLive({ isActive: false, startsAt: null, endsAt: null }, now)).toBe(false);
    expect(isLive({ isActive: true, startsAt: new Date('2026-05-02'), endsAt: null }, now)).toBe(false);
    expect(isLive({ isActive: true, startsAt: null, endsAt: now }, now)).toBe(false);
  });
});

describe('CSV writer', () => {
  it('quotes and neutralises formula-like cells', () => {
    expect(csvCell('a@b.in')).toBe('a@b.in');
    expect(csvCell('x,y')).toBe('"x,y"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+911234')).toBe("'+911234");
    expect(csvCell(null)).toBe('');
    expect(toCsv(['a', 'b'], [['1', null]])).toBe('a,b\r\n1,\r\n');
  });
});
