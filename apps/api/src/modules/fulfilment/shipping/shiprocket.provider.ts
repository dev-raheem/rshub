import { Injectable, Logger } from '@nestjs/common';
import { ShiprocketClient, shippingProviderError, type SrTrackActivity } from './shiprocket.client.js';
import { buildAdhocOrderPayload } from './shiprocket-payload.js';
import { mapShiprocketStatus, parseShiprocketTimestamp, titleCaseStatus } from './shiprocket-status.js';
import type {
  CourierEvent,
  CreatedShipment,
  ProviderShipmentRef,
  ServiceabilityResult,
  ShipmentContext,
  ShippingProvider,
} from './shipping-provider.js';

export const shiprocketTrackingUrl = (awb: string) => `https://shiprocket.co/tracking/${encodeURIComponent(awb)}`;

/** Shiprocket aggregator: books the package, assigns an AWB, schedules pickup and generates the label. */
@Injectable()
export class ShiprocketProvider implements ShippingProvider {
  readonly kind = 'SHIPROCKET' as const;
  private readonly logger = new Logger(ShiprocketProvider.name);

  constructor(private readonly client: ShiprocketClient) {}

  async createShipment(ctx: ShipmentContext): Promise<CreatedShipment> {
    this.client.assertConfigured();
    const order = await this.client.createAdhocOrder(buildAdhocOrderPayload(ctx, this.client.pickupLocation));
    if (order.order_id == null || order.shipment_id == null) {
      throw shippingProviderError('Shiprocket did not create the shipment. Check the pickup location and address details.');
    }
    const srOrderId = String(order.order_id);
    const srShipmentId = String(order.shipment_id);
    try {
      const awb = await this.client.assignAwb(srShipmentId);
      const data = awb.response?.data;
      if (awb.awb_assign_status !== 1 || data?.awb_code == null || data.awb_code === '') {
        throw shippingProviderError(`Shiprocket could not assign a courier: ${data?.awb_assign_error ?? awb.message ?? 'no courier available'}`);
      }
      const awbCode = String(data.awb_code);
      try {
        await this.client.generatePickup(srShipmentId);
      } catch (err) {
        this.logger.warn(`Pickup request for Shiprocket shipment ${srShipmentId} failed: ${(err as Error).message}`);
      }
      let labelUrl: string | null = null;
      try {
        labelUrl = (await this.client.generateLabel(srShipmentId)).label_url ?? null;
      } catch (err) {
        this.logger.warn(`Label generation for Shiprocket shipment ${srShipmentId} failed: ${(err as Error).message}`);
      }
      return {
        awbCode,
        courierName: data.courier_name ?? 'Shiprocket',
        trackingUrl: shiprocketTrackingUrl(awbCode),
        providerOrderId: srOrderId,
        providerShipmentId: srShipmentId,
        labelUrl,
        expectedDeliveryAt: parseShiprocketTimestamp(data.etd ?? null),
      };
    } catch (err) {
      // Don't leave a half-booked order behind in Shiprocket.
      await this.client.cancelOrders([srOrderId]).catch((e: Error) => this.logger.error(`Could not cancel Shiprocket order ${srOrderId}: ${e.message}`));
      throw err;
    }
  }

  async track(awbCode: string): Promise<CourierEvent[]> {
    const res = await this.client.trackAwb(awbCode);
    const activities: SrTrackActivity[] = res.tracking_data?.shipment_track_activities ?? [];
    return activities
      .map((a): CourierEvent | null => {
        const raw = a['sr-status-label'] || a.activity || a.status || 'UPDATE';
        const occurredAt = parseShiprocketTimestamp(a.date ?? null);
        return occurredAt
          ? {
              rawStatus: raw,
              status: mapShiprocketStatus(raw),
              description: a.activity ? `${titleCaseStatus(raw)} — ${a.activity}` : titleCaseStatus(raw),
              activity: a.activity ?? null,
              location: a.location ?? null,
              occurredAt,
            }
          : null;
      })
      .filter((e): e is CourierEvent => !!e)
      .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
  }

  async cancel(shipment: ProviderShipmentRef): Promise<void> {
    if (!shipment.providerOrderId) return;
    await this.client.cancelOrders([shipment.providerOrderId]);
  }

  async serviceability(pickupPincode: string | null, deliveryPincode: string, weightGrams: number, cod: boolean): Promise<ServiceabilityResult> {
    const pickup = pickupPincode ?? (await this.client.pickupPincode());
    if (!pickup) throw shippingProviderError('The Shiprocket pickup location has no PIN code configured.');
    const res = await this.client.serviceability({
      pickup_postcode: pickup,
      delivery_postcode: deliveryPincode,
      weight: Math.max(0.1, Math.round(weightGrams / 10) / 100),
      cod: cod ? 1 : 0,
    });
    const couriers = res?.data?.available_courier_companies ?? [];
    if (couriers.length === 0) return { serviceable: false, etaDays: null, codAvailable: false };
    const recommended = couriers.find((c) => c.courier_company_id === res?.data?.recommended_courier_company_id);
    const days = couriers.map((c) => Number(c.estimated_delivery_days)).filter((d) => Number.isFinite(d) && d > 0);
    const eta = Number(recommended?.estimated_delivery_days) > 0 ? Number(recommended!.estimated_delivery_days) : days.length ? Math.min(...days) : null;
    return { serviceable: true, etaDays: eta, codAvailable: couriers.some((c) => c.cod === 1) };
  }
}
