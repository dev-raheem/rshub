import { DEFAULT_SETTINGS, type SettingKey } from '@rshub/shared';
import { isSettingKey, parseSettingValue, SETTING_KEYS, SETTING_SCHEMAS } from './settings-schemas.js';

describe('platform setting schemas', () => {
  it('has a schema for every DEFAULT_SETTINGS key', () => {
    expect(Object.keys(SETTING_SCHEMAS).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
    expect(SETTING_KEYS).toHaveLength(Object.keys(DEFAULT_SETTINGS).length);
  });

  it('recognises known keys only', () => {
    expect(isSettingKey('shipping.feePaise')).toBe(true);
    expect(isSettingKey('shipping.unknown')).toBe(false);
    expect(isSettingKey('__proto__')).toBe(false);
  });

  it('requires non-negative integers for *Paise keys', () => {
    expect(parseSettingValue('shipping.feePaise', 4900)).toEqual({ ok: true, value: 4900 });
    expect(parseSettingValue('shipping.feePaise', -1).ok).toBe(false);
    expect(parseSettingValue('shipping.feePaise', 49.5).ok).toBe(false);
    expect(parseSettingValue('payment.codMaxOrderPaise', '100').ok).toBe(false);
  });

  it('bounds *Bps keys to 0–10000', () => {
    for (const key of Object.keys(DEFAULT_SETTINGS).filter((k) => k.endsWith('Bps')) as SettingKey[]) {
      expect(parseSettingValue(key, 10_000).ok).toBe(true);
      expect(parseSettingValue(key, 10_001).ok).toBe(false);
      expect(parseSettingValue(key, -5).ok).toBe(false);
    }
  });

  it('validates booleans, the shipping provider enum and structured objects', () => {
    expect(parseSettingValue('payment.codEnabled', false).ok).toBe(true);
    expect(parseSettingValue('payment.codEnabled', 'false').ok).toBe(false);
    expect(parseSettingValue('shipping.provider', 'SHIPROCKET').ok).toBe(true);
    expect(parseSettingValue('shipping.provider', 'DELHIVERY').ok).toBe(false);
    const officer = { name: 'Priya Nair', email: 'Grievance@RSHUB.in', phone: '+91 98765 43210', address: '1 MG Road, Bengaluru 560001' };
    expect(parseSettingValue('platform.grievanceOfficer', officer)).toEqual({ ok: true, value: { ...officer, email: 'grievance@rshub.in' } });
    const missing = parseSettingValue('platform.grievanceOfficer', { name: 'Priya' });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.issues.map((i) => i.path)).toEqual(expect.arrayContaining(['value.email', 'value.phone', 'value.address']));
    expect(parseSettingValue('platform.grievanceOfficer', { ...officer, extra: 1 }).ok).toBe(false);
    expect(parseSettingValue('platform.legalEntity', { name: 'RSHUB Pvt Ltd', gstin: '', cin: 'u74999mh2020ptc123456', address: 'Mumbai 400001' })).toEqual({
      ok: true,
      value: { name: 'RSHUB Pvt Ltd', gstin: '', cin: 'U74999MH2020PTC123456', address: 'Mumbai 400001' },
    });
    expect(parseSettingValue('platform.legalEntity', { name: 'RSHUB', gstin: 'BAD', cin: '', address: 'Mumbai 400001' }).ok).toBe(false);
  });
});
