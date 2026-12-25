import { manualEtaDays, stateForPincode } from './pincode-zones.js';

describe('pincode zones', () => {
  it('maps PIN prefixes to states with the most specific prefix winning', () => {
    expect(stateForPincode('110001')).toBe('DL');
    expect(stateForPincode('400001')).toBe('MH');
    expect(stateForPincode('411001')).toBe('MH');
    expect(stateForPincode('403001')).toBe('GA');
    expect(stateForPincode('560001')).toBe('KA');
    expect(stateForPincode('500001')).toBe('TG');
    expect(stateForPincode('520001')).toBe('AP');
    expect(stateForPincode('160017')).toBe('CH');
    expect(stateForPincode('194101')).toBe('LA');
    expect(stateForPincode('190001')).toBe('JK');
    expect(stateForPincode('737101')).toBe('SK');
    expect(stateForPincode('781001')).toBe('AS');
    expect(stateForPincode('793001')).toBe('ML');
    expect(stateForPincode('834001')).toBe('JH');
    expect(stateForPincode('800001')).toBe('BR');
    expect(stateForPincode('248001')).toBe('UK');
    expect(stateForPincode('226001')).toBe('UP');
    expect(stateForPincode('682555')).toBe('LD');
    expect(stateForPincode('682001')).toBe('KL');
  });

  it('returns null for invalid or unmapped codes', () => {
    expect(stateForPincode('012345')).toBeNull();
    expect(stateForPincode('12345')).toBeNull();
    expect(stateForPincode('abcdef')).toBeNull();
    expect(stateForPincode('999999')).toBeNull();
    expect(stateForPincode(null)).toBeNull();
  });

  it('estimates manual ETA by zone', () => {
    expect(manualEtaDays('MH', 'MH')).toBe(3);
    expect(manualEtaDays('MH', 'KA')).toBe(5);
    expect(manualEtaDays('MH', 'AS')).toBe(7);
    expect(manualEtaDays('JK', 'DL')).toBe(7);
    expect(manualEtaDays(null, 'DL')).toBe(5);
    expect(manualEtaDays(null, 'MN')).toBe(7);
  });
});
