import { afterEach, describe, expect, it, vi } from 'vitest';
import { imageSrc } from './utils';

describe('imageSrc', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('makes same-site media URLs root-relative so next/image optimizes them locally', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://shop.example/');
    expect(imageSrc('https://shop.example/media/seed/a.webp')).toBe('/media/seed/a.webp');
  });

  it('leaves other hosts and non-media paths untouched', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://shop.example');
    expect(imageSrc('https://cdn.example/media/a.webp')).toBe('https://cdn.example/media/a.webp');
    expect(imageSrc('https://shop.example/icon.svg')).toBe('https://shop.example/icon.svg');
    expect(imageSrc('http://localhost:4000/media/a.webp')).toBe('http://localhost:4000/media/a.webp');
  });
});
