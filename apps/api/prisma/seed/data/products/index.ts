import type { SeedProduct } from '../types.js';
import { ELECTRONICS_PRODUCTS } from './electronics.js';
import { FASHION_PRODUCTS } from './fashion.js';
import { HOME_PRODUCTS } from './home.js';
import { LIFESTYLE_PRODUCTS } from './lifestyle.js';

/** The full demo catalogue (order matters only for deterministic publish dates). */
export const DEMO_PRODUCTS: SeedProduct[] = [...ELECTRONICS_PRODUCTS, ...FASHION_PRODUCTS, ...HOME_PRODUCTS, ...LIFESTYLE_PRODUCTS];
