import { Module } from '@nestjs/common';
import { CartController } from './cart.controller.js';
import { CartService } from './cart.service.js';

/**
 * Customer cart (persistent, live-priced through PricingContextService) + guest cart preview.
 * CartService is exported for the wishlist "move to cart" flow (same workstream).
 */
@Module({ controllers: [CartController], providers: [CartService], exports: [CartService] })
export class CartModule {}
