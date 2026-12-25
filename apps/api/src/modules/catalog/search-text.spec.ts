import { applyCorrections, buildPrefixTsQuery, escapeLike, parseSearch } from './search-text.js';

describe('search-text', () => {
  it('builds prefix terms for every word', () => {
    expect(buildPrefixTsQuery('iph')).toBe("'iph':*");
    expect(buildPrefixTsQuery('Apple  iPhone 15')).toBe("'apple':* & 'iphone':* & '15':*");
  });

  it('supports websearch-style exclusions and OR groups', () => {
    expect(buildPrefixTsQuery('phone -samsung')).toBe("'phone':* & !'samsung'");
    expect(buildPrefixTsQuery('shoes or boots')).toBe("('shoes':*) | ('boots':*)");
    expect(buildPrefixTsQuery('"red shoes" -nike or boots')).toBe("('red':* & 'shoes':* & !'nike') | ('boots':*)");
  });

  it('never lets tsquery operators or quotes through', () => {
    const q = buildPrefixTsQuery("a':* | b & !c (d) <-> e\\ f'");
    expect(q).not.toMatch(/[()|<>\\]/);
    expect(q).toBe("'a':* & 'b':* & 'c':* & 'd':* & 'e':* & 'f':*");
  });

  it('keeps alphanumeric model numbers and unicode words', () => {
    expect(buildPrefixTsQuery('Galaxy A15 5G')).toBe("'galaxy':* & 'a15':* & '5g':*");
    expect(buildPrefixTsQuery('साड़ी')).toBe("'साड़ी':*");
  });

  it('returns null when there is no positive word', () => {
    expect(buildPrefixTsQuery('-nike')).toBeNull();
    expect(buildPrefixTsQuery('!!!')).toBeNull();
  });

  it('caps the number of tokens', () => {
    const q = buildPrefixTsQuery(Array.from({ length: 30 }, (_, i) => `w${i}`).join(' '))!;
    expect(q.split('&')).toHaveLength(10);
  });

  it('parseSearch normalises input and extracts positive words', () => {
    expect(parseSearch('   ')).toBeNull();
    expect(parseSearch('?!')).toBeNull();
    const p = parseSearch('  Samsnug   galaxy -case ')!;
    expect(p.text).toBe('Samsnug galaxy -case');
    expect(p.words).toEqual(['samsnug', 'galaxy']);
    expect(p.prefixQuery).toBe("'samsnug':* & 'galaxy':* & !'case'");
  });

  it('escapes LIKE wildcards', () => {
    expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
  });

  it('applies corrections only when something changed', () => {
    expect(applyCorrections(['iphnoe', 'case'], new Map([['iphnoe', 'iphone'], ['case', 'case']]))).toBe('iphone case');
    expect(applyCorrections(['iphone'], new Map([['iphone', 'iphone']]))).toBeNull();
    expect(applyCorrections(['zzz'], new Map([['zzz', null]]))).toBeNull();
  });
});
