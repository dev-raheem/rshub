import { describe, expect, it } from 'vitest';
import { groupByInitial } from './group';

describe('groupByInitial', () => {
  it('groups alphabetically with non-letters last', () => {
    const g = groupByInitial(['boAt', 'apple', '3M', 'Bajaj', 'Asus'], (s) => s);
    expect(g.map((x) => x.key)).toEqual(['A', 'B', '#']);
    expect(g[0]!.items).toEqual(['apple', 'Asus']);
    expect(g[1]!.items).toEqual(['Bajaj', 'boAt']);
    expect(g[2]!.items).toEqual(['3M']);
  });

  it('returns nothing for an empty list', () => {
    expect(groupByInitial([], String)).toEqual([]);
  });
});
