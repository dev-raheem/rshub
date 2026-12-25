import { createHash } from 'node:crypto';
import type { ShiprocketWebhookPayload } from '../fulfilment.schemas.js';
import type { CourierUpdate } from './courier-tracking.service.js';
import { isRtoStatus, normalizeCourierStatus, parseShiprocketTimestamp } from './shiprocket-status.js';

const clean = (v: string | null | undefined): string | null => {
  const t = typeof v === 'string' ? v.trim() : '';
  return t ? t.slice(0, 300) : null;
};

/**
 * Converts a Shiprocket tracking webhook into a CourierUpdate. The latest scan supplies the location
 * and activity text. Return legs (`is_return`) and RTO statuses are recorded as tracking events only.
 * When the payload carries no usable timestamp the event is keyed by a hash of the payload, so a
 * redelivered webhook is still recognised as a duplicate.
 */
export function courierUpdateFromWebhook(p: ShiprocketWebhookPayload, receivedAt = new Date()): CourierUpdate {
  const scans = [...(p.scans ?? [])]
    .map((s) => ({ ...s, at: parseShiprocketTimestamp(s.date ?? null) }))
    .sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));
  const last = scans.at(-1);
  const stamped = parseShiprocketTimestamp(p.current_timestamp ?? null) ?? last?.at ?? null;
  const isReturn = String((p as Record<string, unknown>).is_return ?? '0') === '1' || (p as Record<string, unknown>).is_return === true;
  const status = normalizeCourierStatus(p.current_status);
  return {
    awb: p.awb,
    rawStatus: p.current_status,
    occurredAt: stamped ?? receivedAt,
    activity: clean(last?.activity),
    location: clean(last?.location),
    etd: parseShiprocketTimestamp(p.etd ?? null),
    trackOnly: isReturn || isRtoStatus(p.current_status),
    eventId: stamped ? undefined : `${p.awb}:${status}:nots:${createHash('sha256').update(JSON.stringify(p)).digest('hex').slice(0, 24)}`,
    payload: p,
  };
}
