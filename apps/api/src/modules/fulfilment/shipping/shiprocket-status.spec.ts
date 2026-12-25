import { courierSteps, isRtoStatus, mapShiprocketStatus, parseShiprocketTimestamp, titleCaseStatus } from './shiprocket-status.js';

describe('Shiprocket status mapping', () => {
  it('maps forward statuses', () => {
    expect(mapShiprocketStatus('PICKED UP')).toBe('SHIPPED');
    expect(mapShiprocketStatus('In Transit')).toBe('SHIPPED');
    expect(mapShiprocketStatus('in_transit')).toBe('SHIPPED');
    expect(mapShiprocketStatus('OUT FOR DELIVERY')).toBe('OUT_FOR_DELIVERY');
    expect(mapShiprocketStatus('DELIVERED')).toBe('DELIVERED');
  });

  it('records RTO and unknown statuses as events only', () => {
    expect(isRtoStatus('RTO INITIATED')).toBe(true);
    expect(isRtoStatus('RTO DELIVERED')).toBe(true);
    expect(mapShiprocketStatus('RTO DELIVERED')).toBeNull();
    expect(mapShiprocketStatus('RTO IN TRANSIT')).toBeNull();
    expect(mapShiprocketStatus('PICKUP SCHEDULED')).toBeNull();
    expect(mapShiprocketStatus('UNDELIVERED')).toBeNull();
  });

  it('computes legal courier steps', () => {
    expect(courierSteps('PACKED', 'SHIPPED')).toEqual(['SHIPPED']);
    expect(courierSteps('SHIPPED', 'SHIPPED')).toEqual([]);
    expect(courierSteps('SHIPPED', 'OUT_FOR_DELIVERY')).toEqual(['OUT_FOR_DELIVERY']);
    expect(courierSteps('OUT_FOR_DELIVERY', 'DELIVERED')).toEqual(['DELIVERED']);
    expect(courierSteps('PACKED', 'DELIVERED')).toEqual(['SHIPPED', 'DELIVERED']);
    expect(courierSteps('DELIVERED', 'SHIPPED')).toEqual([]);
    expect(courierSteps('CONFIRMED', 'SHIPPED')).toEqual([]);
    expect(courierSteps('CANCELLED', 'DELIVERED')).toEqual([]);
    expect(courierSteps('SHIPPED', null)).toEqual([]);
  });

  it('parses Shiprocket timestamps as IST', () => {
    expect(parseShiprocketTimestamp('23 05 2023 11:43:52')?.toISOString()).toBe('2023-05-23T06:13:52.000Z');
    expect(parseShiprocketTimestamp('23-05-2023 11:43:52')?.toISOString()).toBe('2023-05-23T06:13:52.000Z');
    expect(parseShiprocketTimestamp('2023-05-23 11:43:52')?.toISOString()).toBe('2023-05-23T06:13:52.000Z');
    expect(parseShiprocketTimestamp('2023-05-23T11:43:52+05:30')?.toISOString()).toBe('2023-05-23T06:13:52.000Z');
    expect(parseShiprocketTimestamp('2023-05-23')?.toISOString()).toBe('2023-05-22T18:30:00.000Z');
    expect(parseShiprocketTimestamp('yesterday')).toBeNull();
    expect(parseShiprocketTimestamp('2023-13-23 11:43:52')).toBeNull();
    expect(parseShiprocketTimestamp(undefined)).toBeNull();
  });

  it('title-cases statuses for the timeline', () => {
    expect(titleCaseStatus('IN TRANSIT')).toBe('In Transit');
    expect(titleCaseStatus('rto_initiated')).toBe('RTO Initiated');
  });
});
