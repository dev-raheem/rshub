import { Injectable } from '@nestjs/common';
import type { OrderStatus } from '@rshub/shared';
import { AppException, ErrorCode } from '../../../common/errors/app-exception.js';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { manualEtaDays, PINCODE_RE, stateForPincode } from './pincode-zones.js';
import type { CourierEvent, CreatedShipment, ServiceabilityResult, ShipmentContext, ShippingProvider } from './shipping-provider.js';

/**
 * Manual shipping: the seller books any courier themselves and enters the courier name, AWB and
 * (optionally) a tracking URL. Delivery progress is updated by the seller or an admin.
 */
@Injectable()
export class ManualShippingProvider implements ShippingProvider {
  readonly kind = 'MANUAL' as const;

  constructor(private readonly prisma: PrismaService) {}

  async createShipment(ctx: ShipmentContext): Promise<CreatedShipment> {
    if (!ctx.manual?.courierName || !ctx.manual.awbCode) {
      throw AppException.badRequest('Enter the courier name and AWB (tracking) number to ship this order.', ErrorCode.VALIDATION_FAILED);
    }
    const eta = manualEtaDays(ctx.pickup.state, ctx.delivery.state);
    return {
      awbCode: ctx.manual.awbCode,
      courierName: ctx.manual.courierName,
      trackingUrl: ctx.manual.trackingUrl ?? null,
      providerOrderId: null,
      providerShipmentId: null,
      labelUrl: null,
      expectedDeliveryAt: new Date(Date.now() + eta * 86_400_000),
    };
  }

  /** No courier API: the timeline is whatever the seller/admin recorded. */
  async track(awbCode: string): Promise<CourierEvent[]> {
    const shipment = await this.prisma.shipment.findUnique({
      where: { awbCode },
      select: { events: { orderBy: { occurredAt: 'asc' } } },
    });
    return (shipment?.events ?? []).map((e) => ({
      rawStatus: e.status ?? 'UPDATE',
      status: (e.status as OrderStatus | null) ?? null,
      description: e.description,
      location: e.location,
      occurredAt: e.occurredAt,
    }));
  }

  /** Nothing to cancel externally — the seller cancels with their courier directly. */
  async cancel(): Promise<void> {}

  async serviceability(pickupPincode: string | null, deliveryPincode: string): Promise<ServiceabilityResult> {
    if (!PINCODE_RE.test(deliveryPincode)) return { serviceable: false, etaDays: null, codAvailable: false };
    const eta = manualEtaDays(pickupPincode ? stateForPincode(pickupPincode) : null, stateForPincode(deliveryPincode));
    return { serviceable: true, etaDays: eta, codAvailable: true };
  }
}
