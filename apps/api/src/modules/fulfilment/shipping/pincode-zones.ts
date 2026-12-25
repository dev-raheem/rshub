import { STATE_CODES, type StateCode } from '@rshub/shared';

/** A valid Indian PIN code: 6 digits, first digit 1-9. */
export const PINCODE_RE = /^[1-9]\d{5}$/;

/**
 * India Post PIN prefix → state. The first digit is the postal zone, the first 2-3 digits the
 * sorting district/circle. Longer prefixes take precedence. This is used only for delivery ETA
 * estimates (same-state vs cross-state vs remote), never for tax: GST uses the address state code.
 */
const PREFIXES: [string, StateCode][] = [
  // 5-digit overrides
  ['68255', 'LD'],
  // 3-digit overrides inside larger circles
  ['160', 'CH'],
  ['194', 'LA'],
  ['403', 'GA'],
  ['605', 'PY'],
  ['737', 'SK'],
  ['744', 'AN'],
  ['246', 'UK'], ['248', 'UK'], ['249', 'UK'], ['263', 'UK'],
  ['500', 'TG'], ['501', 'TG'], ['502', 'TG'], ['503', 'TG'], ['504', 'TG'], ['505', 'TG'], ['506', 'TG'], ['507', 'TG'], ['508', 'TG'], ['509', 'TG'],
  ['790', 'AR'], ['791', 'AR'], ['792', 'AR'],
  ['793', 'ML'], ['794', 'ML'],
  ['795', 'MN'],
  ['796', 'MZ'],
  ['797', 'NL'], ['798', 'NL'],
  ['799', 'TR'],
  ['814', 'JH'], ['815', 'JH'], ['816', 'JH'], ['822', 'JH'], ['825', 'JH'], ['826', 'JH'], ['827', 'JH'], ['828', 'JH'], ['829', 'JH'],
  ['831', 'JH'], ['832', 'JH'], ['833', 'JH'], ['834', 'JH'], ['835', 'JH'],
  // 2-digit circles
  ['11', 'DL'],
  ['12', 'HR'], ['13', 'HR'],
  ['14', 'PB'], ['15', 'PB'], ['16', 'PB'],
  ['17', 'HP'],
  ['18', 'JK'], ['19', 'JK'],
  ['20', 'UP'], ['21', 'UP'], ['22', 'UP'], ['23', 'UP'], ['24', 'UP'], ['25', 'UP'], ['26', 'UP'], ['27', 'UP'], ['28', 'UP'],
  ['30', 'RJ'], ['31', 'RJ'], ['32', 'RJ'], ['33', 'RJ'], ['34', 'RJ'],
  ['36', 'GJ'], ['37', 'GJ'], ['38', 'GJ'], ['39', 'GJ'],
  ['40', 'MH'], ['41', 'MH'], ['42', 'MH'], ['43', 'MH'], ['44', 'MH'],
  ['45', 'MP'], ['46', 'MP'], ['47', 'MP'], ['48', 'MP'],
  ['49', 'CG'],
  ['51', 'AP'], ['52', 'AP'], ['53', 'AP'],
  ['56', 'KA'], ['57', 'KA'], ['58', 'KA'], ['59', 'KA'],
  ['60', 'TN'], ['61', 'TN'], ['62', 'TN'], ['63', 'TN'], ['64', 'TN'],
  ['67', 'KL'], ['68', 'KL'], ['69', 'KL'],
  ['70', 'WB'], ['71', 'WB'], ['72', 'WB'], ['73', 'WB'], ['74', 'WB'],
  ['75', 'OD'], ['76', 'OD'], ['77', 'OD'],
  ['78', 'AS'],
  ['80', 'BR'], ['81', 'BR'], ['82', 'BR'], ['83', 'BR'], ['84', 'BR'], ['85', 'BR'],
];
const SORTED = [...PREFIXES].sort((a, b) => b[0].length - a[0].length);

/** Best-effort state for a PIN code (null for invalid or unmapped codes such as Army Post Office 9xxxxx). */
export function stateForPincode(pincode: string | null | undefined): StateCode | null {
  if (!pincode || !PINCODE_RE.test(pincode)) return null;
  return SORTED.find(([prefix]) => pincode.startsWith(prefix))?.[1] ?? null;
}

/** North-east, J&K/Ladakh and island territories: longer surface transit times. */
const REMOTE: ReadonlySet<string> = new Set(['JK', 'LA', 'AR', 'AS', 'MN', 'ML', 'MZ', 'NL', 'SK', 'TR', 'AN', 'LD']);

export function isRemoteState(state: string | null | undefined): boolean {
  return !!state && REMOTE.has(state);
}

export function isStateCode(value: string | null | undefined): value is StateCode {
  return !!value && (STATE_CODES as readonly string[]).includes(value);
}

/**
 * Manual-shipping delivery promise by zone: same state 3 days, remote regions 7 days, else 5 days.
 * An unknown origin (e.g. no product context) is treated as cross-state.
 */
export function manualEtaDays(pickupState: string | null | undefined, deliveryState: string | null | undefined): number {
  if (pickupState && deliveryState && pickupState === deliveryState) return 3;
  if (isRemoteState(deliveryState) || isRemoteState(pickupState)) return 7;
  return 5;
}
