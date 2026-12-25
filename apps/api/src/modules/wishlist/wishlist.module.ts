import { Module } from '@nestjs/common';
import { CartModule } from '../cart/cart.module.js';
import { WishlistController } from './wishlist.controller.js';
import { WishlistService } from './wishlist.service.js';

/** Saved products (ProductCard list, heart-icon ids, move to cart). */
@Module({ imports: [CartModule], controllers: [WishlistController], providers: [WishlistService] })
export class WishlistModule {}
