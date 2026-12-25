import { canTransition, type OrderStatus } from '@rshub/shared';

/** Upper-case, single-spaced status label ("in_transit" → "IN TRANSIT"). */
export function normalizeCourierStatus(raw: string): string {
  return raw.replace(/[_\s]+/g, ' ').trim().toUpperCase();
}

/** Return-to-origin statuses are recorded on the timeline only; returns are handled by the returns flow. */
export function isRtoStatus(raw: string): boolean {
  const s = normalizeCourierStatus(raw);
  return s.startsWith('RTO') || s.includes('RETURN');
}

const FORWARD: Record<string, OrderStatus> = {
  'PICKED UP': 'SHIPPED',
  SHIPPED: 'SHIPPED',
  'IN TRANSIT': 'SHIPPED',
  'IN TRANSIT-AT DESTINATION HUB': 'SHIPPED',
  'REACHED AT DESTINATION HUB': 'SHIPPED',
  'REACHED DESTINATION HUB': 'SHIPPED',
  'OUT FOR DELIVERY': 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
};

/**
 * Shiprocket `current_status` → our OrderStatus. Returns null for statuses that should only be recorded
 * as tracking events (pickup scheduling, manifest, delays, undelivered attempts and every RTO status).
 */
export function mapShiprocketStatus(raw: string): OrderStatus | null {
  if (isRtoStatus(raw)) return null;
  return FORWARD[normalizeCourierStatus(raw)] ?? null;
}

/**
 * The legal courier transitions needed to reach `target` from `current`. A package that is still PACKED
 * when the courier reports OUT FOR DELIVERY / DELIVERED (a missed pickup scan) first moves to SHIPPED,
 * so every applied step is a legal state-machine transition. Returns [] when nothing applies.
 */
export function courierSteps(current: OrderStatus, target: OrderStatus | null): OrderStatus[] {
  if (!target) return [];
  if (canTransition(current, target, 'COURIER')) return [target];
  if (current === 'PACKED' && (target === 'OUT_FOR_DELIVERY' || target === 'DELIVERED') && canTransition('SHIPPED', target, 'COURIER')) {
    return ['SHIPPED', target];
  }
  return [];
}

const IST_OFFSET_MIN = 330;

/**
 * Parses Shiprocket timestamps, which arrive in several shapes and without a zone (IST):
 * "23 05 2023 11:43:52", "23-05-2023 11:43:52", "2023-05-23 11:43:52", or ISO-8601 with a zone.
 */
export function parseShiprocketTimestamp(value: string | null | undefined): Date | null {
  if (!value) return null;
  const v = value.trim();
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(v) && v.includes('T')) {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  let m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(v);
  let parts: number[] | null = null;
  if (m) parts = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0)];
  if (!parts) {
    m = /^(\d{2})[ \-/](\d{2})[ \-/](\d{4})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(v);
    if (m) parts = [Number(m[3]), Number(m[2]), Number(m[1]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0)];
  }
  if (!parts) {
    m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (m) parts = [Number(m[1]), Number(m[2]), Number(m[3]), 0, 0, 0];
  }
  if (!parts) return null;
  const [y, mo, d, h, mi, s] = parts as [number, number, number, number, number, number];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return null;
  const utc = Date.UTC(y, mo - 1, d, h, mi, s) - IST_OFFSET_MIN * 60_000;
  const date = new Date(utc);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "IN TRANSIT" → "In Transit" for timeline descriptions. */
export function titleCaseStatus(raw: string): string {
  return normalizeCourierStatus(raw)
    .toLowerCase()
    .replace(/\b([a-z])/g, (c) => c.toUpperCase())
    .replace(/\bRto\b/g, 'RTO');
}
