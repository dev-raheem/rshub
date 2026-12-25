import { Injectable, Logger } from '@nestjs/common';
import type { OrderStatus } from '@rshub/shared';
import { AppException } from '../../../common/errors/app-exception.js';
import { Prisma, PrismaService } from '../../../common/prisma/prisma.service.js';
import { OrderStateService, type StatusChange } from '../../order-state/order-state.service.js';
import { FulfilmentError } from '../fulfilment.dto.js';
import { ShipmentActionsService } from '../shipment-actions.service.js';
import { ShiprocketProvider } from './shiprocket.provider.js';
import { courierSteps, mapShiprocketStatus, normalizeCourierStatus, titleCaseStatus } from './shiprocket-status.js';

export interface CourierUpdate {
  awb: string;
  /** provider status label, e.g. "IN TRANSIT" */
  rawStatus: string;
  occurredAt: Date;
  /** courier scan text, e.g. "Bag received at Pune hub" */
  activity: string | null;
  location: string | null;
  etd?: Date | null;
  /** record on the timeline only, never change status (return-to-origin / reverse legs) */
  trackOnly?: boolean;
  /** overrides the default dedupe key (AWB + status + timestamp) */
  eventId?: string;
  payload: unknown;
}

export type CourierUpdateResult = 'processed' | 'duplicate' | 'ignored';

const PROVIDER = 'shiprocket';
const TX = { timeout: 20_000, maxWait: 10_000 } as const;

/** Dedupe key: AWB + normalised status + event time. */
export function courierEventId(u: Pick<CourierUpdate, 'awb' | 'rawStatus' | 'occurredAt'>): string {
  return `${u.awb}:${normalizeCourierStatus(u.rawStatus)}:${u.occurredAt.toISOString()}`;
}

/** Timeline text for a courier scan: "In Transit — Bag received at hub". */
export function courierDescription(rawStatus: string, activity: string | null): string {
  const label = titleCaseStatus(rawStatus) || 'Courier update';
  return activity && normalizeCourierStatus(activity) !== normalizeCourierStatus(rawStatus) ? `${label} — ${activity}` : label;
}

/**
 * Applies courier tracking updates (Shiprocket webhook or on-demand sync). Each update is recorded once
 * in WebhookEvent (unique provider+eventId, inside the same transaction, so a failed attempt can be
 * retried); mapped statuses move the shipment through OrderStateService as COURIER only when legal,
 * and every update leaves a TrackingEvent on the timeline.
 */
@Injectable()
export class CourierTrackingService {
  private readonly logger = new Logger(CourierTrackingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly orderState: OrderStateService,
    private readonly actions: ShipmentActionsService,
    private readonly shiprocket: ShiprocketProvider,
  ) {}

  async apply(u: CourierUpdate): Promise<{ result: CourierUpdateResult; applied: OrderStatus[] }> {
    const eventId = (u.eventId ?? courierEventId(u)).slice(0, 190);
    const changes: StatusChange[] = [];
    let result: CourierUpdateResult;
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const ev = await tx.webhookEvent.create({
          data: { provider: PROVIDER, eventId, eventType: normalizeCourierStatus(u.rawStatus).slice(0, 100), payload: (u.payload ?? {}) as never, status: 'RECEIVED' },
        });
        const found = await tx.shipment.findUnique({ where: { awbCode: u.awb }, select: { id: true, provider: true } });
        // Only packages booked through Shiprocket are tracked by its webhooks (manual AWBs are seller-typed).
        if (!found || found.provider !== 'SHIPROCKET') {
          await tx.webhookEvent.update({ where: { id: ev.id }, data: { status: 'IGNORED', error: found ? 'Not a Shiprocket shipment' : 'Unknown AWB', processedAt: new Date() } });
          return 'ignored' as const;
        }
        // lock the package row (same lock order as seller/admin actions: shipment → order)
        const rows = await tx.$queryRaw<{ status: OrderStatus }[]>`SELECT "status"::text AS "status" FROM "Shipment" WHERE "id" = ${found.id} FOR UPDATE`;
        const current = rows[0]!.status;
        const steps = u.trackOnly ? [] : courierSteps(current, mapShiprocketStatus(u.rawStatus));
        for (const [idx, to] of steps.entries()) {
          const final = idx === steps.length - 1;
          changes.push(
            await this.orderState.transitionShipment(tx, {
              shipmentId: found.id,
              to,
              actor: 'COURIER',
              source: 'COURIER',
              note: final ? (u.activity ?? null) : null,
              location: u.location,
              occurredAt: u.occurredAt,
            }),
          );
        }
        if (steps.length === 0) {
          await tx.trackingEvent.create({
            data: { shipmentId: found.id, status: null, description: courierDescription(u.rawStatus, u.activity), location: u.location, source: 'COURIER', occurredAt: u.occurredAt },
          });
        }
        const after = steps.at(-1) ?? current;
        if (u.etd && !['DELIVERED', 'CANCELLED'].includes(after)) {
          await tx.shipment.update({ where: { id: found.id }, data: { expectedDeliveryAt: u.etd } });
        }
        await tx.webhookEvent.update({ where: { id: ev.id }, data: { status: 'PROCESSED', processedAt: new Date() } });
        return 'processed' as const;
      }, TX);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return { result: 'duplicate', applied: [] };
      throw err;
    }
    if (changes.length) await this.actions.afterCommit(changes);
    return { result, applied: changes.map((c) => c.to) };
  }

  /** Pull the courier timeline for a Shiprocket package and apply anything new (webhook fallback). */
  async syncShipment(shipmentId: string): Promise<{ fetched: number; processed: number; applied: OrderStatus[] }> {
    const s = await this.prisma.shipment.findUnique({ where: { id: shipmentId }, select: { provider: true, awbCode: true } });
    if (!s) throw AppException.notFound('Shipment');
    if (s.provider !== 'SHIPROCKET' || !s.awbCode) {
      throw AppException.conflict('Only Shiprocket shipments with an AWB can be synced from the courier.', FulfilmentError.PROVIDER_MANAGED);
    }
    const events = await this.shiprocket.track(s.awbCode);
    let processed = 0;
    const applied: OrderStatus[] = [];
    for (const e of events) {
      const r = await this.apply({
        awb: s.awbCode,
        rawStatus: e.rawStatus,
        occurredAt: e.occurredAt,
        activity: e.activity ?? null,
        location: e.location,
        payload: { source: 'sync', rawStatus: e.rawStatus, activity: e.activity ?? null, location: e.location, occurredAt: e.occurredAt.toISOString() },
      });
      if (r.result === 'processed') processed++;
      applied.push(...r.applied);
    }
    this.logger.log(`Synced ${events.length} courier events for shipment ${shipmentId} (${processed} new)`);
    return { fetched: events.length, processed, applied };
  }
}
