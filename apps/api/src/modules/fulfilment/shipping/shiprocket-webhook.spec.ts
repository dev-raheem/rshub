import { shiprocketWebhookSchema } from '../fulfilment.schemas.js';
import { courierDescription, courierEventId } from './courier-tracking.service.js';
import { courierUpdateFromWebhook } from './shiprocket-webhook.js';

const base = {
  awb: 19041424751540,
  courier_name: 'Delhivery Surface',
  current_status: 'IN TRANSIT',
  current_timestamp: '23 05 2023 11:43:52',
  etd: '2023-05-25 15:40:19',
  is_return: 0,
  scans: [
    { date: '2023-05-19 11:59:16', activity: 'Manifested - Manifest uploaded', location: 'Chomu_SamodRd_D (Rajasthan)', 'sr-status-label': 'MANIFEST GENERATED' },
    { date: '2023-05-23 11:40:00', activity: 'Bag received at hub', location: 'Pune_Hub (Maharashtra)', 'sr-status-label': 'IN TRANSIT' },
  ],
};

describe('Shiprocket webhook mapping', () => {
  it('builds a courier update from the latest scan', () => {
    const u = courierUpdateFromWebhook(shiprocketWebhookSchema.parse(base));
    expect(u).toMatchObject({
      awb: '19041424751540',
      rawStatus: 'IN TRANSIT',
      activity: 'Bag received at hub',
      location: 'Pune_Hub (Maharashtra)',
      trackOnly: false,
      eventId: undefined,
    });
    expect(u.occurredAt.toISOString()).toBe('2023-05-23T06:13:52.000Z');
    expect(u.etd?.toISOString()).toBe('2023-05-25T10:10:19.000Z');
    expect(courierEventId(u)).toBe('19041424751540:IN TRANSIT:2023-05-23T06:13:52.000Z');
  });

  it('marks return legs and RTO statuses as tracking-only', () => {
    expect(courierUpdateFromWebhook(shiprocketWebhookSchema.parse({ ...base, is_return: 1 })).trackOnly).toBe(true);
    expect(courierUpdateFromWebhook(shiprocketWebhookSchema.parse({ ...base, current_status: 'RTO INITIATED' })).trackOnly).toBe(true);
  });

  it('falls back to the scan time, then a payload hash, when no timestamp is sent', () => {
    const noTs = shiprocketWebhookSchema.parse({ ...base, current_timestamp: undefined });
    expect(courierUpdateFromWebhook(noTs).occurredAt.toISOString()).toBe('2023-05-23T06:10:00.000Z');
    const bare = shiprocketWebhookSchema.parse({ awb: 'AWB1', current_status: 'DELIVERED' });
    const a = courierUpdateFromWebhook(bare, new Date('2026-01-01T00:00:00Z'));
    const b = courierUpdateFromWebhook(bare, new Date('2026-01-02T00:00:00Z'));
    expect(a.eventId).toMatch(/^AWB1:DELIVERED:nots:[0-9a-f]{24}$/);
    expect(a.eventId).toBe(b.eventId);
    expect(a.location).toBeNull();
  });

  it('describes courier scans for the timeline', () => {
    expect(courierDescription('IN TRANSIT', 'Bag received at hub')).toBe('In Transit — Bag received at hub');
    expect(courierDescription('in_transit', 'In Transit')).toBe('In Transit');
    expect(courierDescription('RTO INITIATED', null)).toBe('RTO Initiated');
  });

  it('rejects payloads without an AWB or status', () => {
    expect(shiprocketWebhookSchema.safeParse({ current_status: 'DELIVERED' }).success).toBe(false);
    expect(shiprocketWebhookSchema.safeParse({ awb: 'A1' }).success).toBe(false);
  });
});
