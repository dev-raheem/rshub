import { AdminModule } from './admin/admin.module.js';
import { AiModule } from './ai/ai.module.js';
import { CartModule } from './cart/cart.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { CheckoutModule } from './checkout/checkout.module.js';
import { CmsModule } from './cms/cms.module.js';
import { CommissionsModule } from './commissions/commissions.module.js';
import { CouponsModule } from './coupons/coupons.module.js';
import { FulfilmentModule } from './fulfilment/fulfilment.module.js';
import { InvoicesModule } from './invoices/invoices.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { PayoutsModule } from './payouts/payouts.module.js';
import { RecommendationsModule } from './recommendations/recommendations.module.js';
import { ReturnsModule } from './returns/returns.module.js';
import { ReviewsModule } from './reviews/reviews.module.js';
import { SellersModule } from './sellers/sellers.module.js';
import { SupportModule } from './support/support.module.js';
import { WishlistModule } from './wishlist/wishlist.module.js';

/**
 * Feature modules owned by individual workstreams. Each module's folder is owned by exactly one
 * workstream; this registry is the only shared file and should not need edits.
 */
export const FEATURE_MODULES = [
  CatalogModule,
  CartModule,
  WishlistModule,
  CouponsModule,
  CheckoutModule,
  OrdersModule,
  PaymentsModule,
  ReturnsModule,
  FulfilmentModule,
  InvoicesModule,
  SellersModule,
  CommissionsModule,
  PayoutsModule,
  AdminModule,
  CmsModule,
  ReviewsModule,
  SupportModule,
  AiModule,
  RecommendationsModule,
];
