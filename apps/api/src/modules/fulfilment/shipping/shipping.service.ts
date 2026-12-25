import { Injectable, Logger } from '@nestjs/common';
import { deliveryEstimate } from '@rshub/shared';
import { AppException } from '../../../common/errors/app-exception.js';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { RedisService } from '../../../common/redis/redis.service.js';
import { SettingsService } from '../../../common/settings/settings.service.js';
import { AppConfig } from '../../../config/app-config.js';
import { publicProductWhere } from '../../catalog/product-card.js';
import type { ServiceabilityResponse, ShippingProviderKind } from '../fulfilment.dto.js';
import { ManualShippingProvider } from './manual.provider.js';
import { ShiprocketClient } from './shiprocket.client.js';
import { ShiprocketProvider } from './shiprocket.provider.js';
import type { ServiceabilityResult, ShippingProvider } from './shipping-provider.js';

const DEFAULT_WEIGHT_GRAMS = 500;

/** Selects the active shipping provider and answers PIN-code serviceability questions. */
@Injectable()
export class ShippingService {
  private readonly logger = new Logger(ShippingService.name);
  private warnedMissingCredentials = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly settings: SettingsService,
    private readonly config: AppConfig,
    private readonly manual: ManualShippingProvider,
    private readonly shiprocket: ShiprocketProvider,
    private readonly shiprocketClient: ShiprocketClient,
  ) {}

  /**
   * Shiprocket is active when the `shipping.provider` setting or SHIPPING_PROVIDER env selects it AND
   * its credentials exist; otherwise sellers ship manually.
   */
  async activeKind(): Promise<ShippingProviderKind> {
    const setting = await this.settings.get('shipping.provider');
    const wantsShiprocket = setting === 'SHIPROCKET' || this.config.env.SHIPPING_PROVIDER === 'SHIPROCKET';
    if (!wantsShiprocket) return 'MANUAL';
    if (!this.shiprocketClient.configured) {
      if (!this.warnedMissingCredentials) {
        this.warnedMissingCredentials = true;
        this.logger.warn('Shiprocket is selected but SHIPROCKET_EMAIL/SHIPROCKET_PASSWORD are missing — falling back to manual shipping');
      }
      return 'MANUAL';
    }
    return 'SHIPROCKET';
  }

  provider(kind: ShippingProviderKind): ShippingProvider {
    return kind === 'SHIPROCKET' ? this.shiprocket : this.manual;
  }

  async active(): Promise<ShippingProvider> {
    return this.provider(await this.activeKind());
  }

  /** Public PIN-code check (optionally for a product, using its seller's pickup PIN and COD flag). */
  async serviceability(pincode: string, productId?: string): Promise<ServiceabilityResponse> {
    let pickupPincode: string | null = null;
    let productCod = true;
    let weightGrams = DEFAULT_WEIGHT_GRAMS;
    if (productId) {
      const product = await this.prisma.product.findFirst({
        where: { ...publicProductWhere, id: productId },
        select: {
          isCodAvailable: true,
          seller: { select: { pickupPincode: true } },
          variants: { where: { isActive: true }, orderBy: [{ isDefault: 'desc' }, { pricePaise: 'asc' }], take: 1, select: { weightGrams: true } },
        },
      });
      if (!product) throw AppException.notFound('Product');
      pickupPincode = product.seller.pickupPincode;
      productCod = product.isCodAvailable;
      weightGrams = product.variants[0]?.weightGrams ?? DEFAULT_WEIGHT_GRAMS;
    }
    const kind = await this.activeKind();
    const provider = this.provider(kind);
    const compute = () => provider.serviceability(pickupPincode, pincode, weightGrams, true);
    let result: ServiceabilityResult;
    if (kind === 'SHIPROCKET') {
      // Courier lanes change rarely: cache aggregator answers for 6 hours. If Shiprocket is unreachable
      // the storefront still gets the zone-based estimate instead of an error.
      try {
        result = await this.redis.remember(`shipping:svc:${kind}:${pickupPincode ?? 'default'}:${pincode}:${Math.ceil(weightGrams / 500)}`, 6 * 3600, compute);
      } catch (err) {
        this.logger.warn(`Shiprocket serviceability failed (${(err as Error).message}); using the zone estimate`);
        result = await this.manual.serviceability(pickupPincode, pincode);
      }
    } else {
      result = await compute();
    }
    const codEnabled = Boolean(await this.settings.get('payment.codEnabled'));
    return {
      serviceable: result.serviceable,
      etaDays: result.serviceable ? result.etaDays : null,
      deliveryEstimate: result.serviceable && result.etaDays ? deliveryEstimate(result.etaDays).label : null,
      codAvailable: result.serviceable && result.codAvailable && productCod && codEnabled,
    };
  }
}
