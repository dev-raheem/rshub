import { describe, expect, it } from 'vitest';
import {
  activeChips,
  clearFilters,
  hasFilters,
  listingHref,
  parseListingParams,
  resultRange,
  rupeesInputToPaise,
  paiseToRupeesInput,
  toApiQueryString,
  toggleListValue,
  updateParams,
} from './listing-params';

describe('parseListingParams', () => {
  it('parses every supported param', () => {
    const p = parseListingParams({
      q: ' phone ',
      category: 'Mobiles',
      brand: ['voltix', 'Nova,voltix'],
      minPrice: '100000',
      maxPrice: '1500000',
      rating: '4',
      discount: '25',
      inStock: 'true',
      color: 'Black',
      size: ['M', 'L'],
      sort: 'price_asc',
      page: '3',
    });
    expect(p).toEqual({
      q: 'phone',
      category: 'mobiles',
      brand: ['voltix', 'nova'],
      minPrice: 100000,
      maxPrice: 1500000,
      rating: 4,
      discount: 25,
      inStock: true,
      color: ['Black'],
      size: ['M', 'L'],
      sort: 'price_asc',
      page: 3,
    });
  });

  it('ignores invalid values and picks sensible defaults', () => {
    const p = parseListingParams({ sort: 'hack', page: '-1', rating: '9', minPrice: 'abc', inStock: 'false' });
    expect(p.sort).toBe('popular');
    expect(p.page).toBe(1);
    expect(p.rating).toBeNull();
    expect(p.minPrice).toBeNull();
    expect(p.inStock).toBe(false);
    expect(parseListingParams({ q: 'tv' }).sort).toBe('relevance');
  });

  it('drops a max price below the min price', () => {
    expect(parseListingParams({ minPrice: '5000', maxPrice: '100' }).maxPrice).toBeNull();
  });
});

describe('urls', () => {
  it('builds clean listing hrefs without defaults', () => {
    const p = parseListingParams({ q: 'shoes' });
    expect(listingHref('/search', p)).toBe('/search?q=shoes');
    expect(listingHref('/c/fashion', parseListingParams({}))).toBe('/c/fashion');
    expect(listingHref('/search', { ...p, page: 2, sort: 'newest' })).toBe('/search?q=shoes&sort=newest&page=2');
  });

  it('builds the API query with fixed route filters', () => {
    const p = parseListingParams({ brand: 'x', inStock: '1', page: '2' });
    const qs = new URLSearchParams(toApiQueryString(p, { category: 'mobiles' }));
    expect(qs.get('category')).toBe('mobiles');
    expect(qs.getAll('brand')).toEqual(['x']);
    expect(qs.get('inStock')).toBe('true');
    expect(qs.get('page')).toBe('2');
    expect(qs.get('pageSize')).toBe('24');
    const fixedBrand = new URLSearchParams(toApiQueryString(p, { brand: 'nova' }));
    expect(fixedBrand.getAll('brand')).toEqual(['nova']);
  });

  it('never sends inStock=false (the API would coerce it to true)', () => {
    expect(toApiQueryString(parseListingParams({}))).not.toContain('inStock');
  });
});

describe('filter changes', () => {
  it('resets to page 1 on filter changes but not on explicit page changes', () => {
    const p = parseListingParams({ page: '4' });
    expect(updateParams(p, { rating: 4 }).page).toBe(1);
    expect(updateParams(p, { page: 5 }).page).toBe(5);
  });

  it('toggles list values', () => {
    const p = parseListingParams({ color: 'Red' });
    expect(toggleListValue(p, 'color', 'red').color).toEqual([]);
    expect(toggleListValue(p, 'color', 'Blue').color).toEqual(['Red', 'Blue']);
    expect(toggleListValue(p, 'brand', 'Nova').brand).toEqual(['nova']);
  });

  it('builds chips that each remove one filter', () => {
    const p = parseListingParams({ brand: 'nova', minPrice: '100000', maxPrice: '200000', inStock: 'true' });
    const chips = activeChips(p, { brands: new Map([['nova', 'Nova']]) });
    expect(chips.map((c) => c.label)).toEqual(['Nova', '₹1,000 – ₹2,000', 'In stock']);
    expect(chips[0]!.next.brand).toEqual([]);
    expect(chips[1]!.next.minPrice).toBeNull();
    expect(hasFilters(p)).toBe(true);
    expect(hasFilters(clearFilters(p))).toBe(false);
  });
});

describe('money input', () => {
  it('converts rupee input to paise', () => {
    expect(rupeesInputToPaise('1,499')).toBe(149900);
    expect(rupeesInputToPaise('₹ 99.5')).toBe(9950);
    expect(rupeesInputToPaise('')).toBeNull();
    expect(rupeesInputToPaise('12abc')).toBeNaN();
    expect(paiseToRupeesInput(149900)).toBe('1499');
    expect(paiseToRupeesInput(9950)).toBe('99.50');
  });

  it('computes the visible result range', () => {
    expect(resultRange(2, 24, 30)).toEqual({ from: 25, to: 30 });
    expect(resultRange(1, 24, 0)).toEqual({ from: 0, to: 0 });
  });
});
