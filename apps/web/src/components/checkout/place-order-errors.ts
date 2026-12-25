import { asApiError, friendlyError } from '../account/errors';

export interface OutOfStockItem {
  title: string;
  variantTitle: string | null;
  requested: number | null;
  available: number | null;
}

export type PlaceOrderProblem =
  | { kind: 'PRICE_CHANGED'; message: string; newTotalPaise: number | null }
  | { kind: 'OUT_OF_STOCK'; message: string; items: OutOfStockItem[] }
  | { kind: 'COD_UNAVAILABLE'; message: string }
  | { kind: 'COUPON_INVALID'; message: string }
  | { kind: 'CART_EMPTY'; message: string }
  | { kind: 'ADDRESS'; message: string }
  | { kind: 'OTHER'; message: string };

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** PRICE_CHANGED carries the new quote summary; accept PriceSummary, { summary }, a CheckoutQuote or { quote }. */
export function newTotalFromDetails(details: unknown): number | null {
  const d = obj(details);
  if (!d) return null;
  return (
    num(d.totalPaise) ??
    num(obj(d.summary)?.totalPaise) ??
    num(obj(obj(d.quote)?.summary)?.totalPaise) ??
    num(d.newTotalPaise) ??
    num(d.actualTotalPaise) ??
    null
  );
}

/** OUT_OF_STOCK carries the offending lines; accept an array or { lines | items }. */
export function outOfStockItemsFromDetails(details: unknown): OutOfStockItem[] {
  const d = obj(details);
  const list: unknown = Array.isArray(details) ? details : (d?.lines ?? d?.items ?? d?.unavailable ?? null);
  if (!Array.isArray(list)) return [];
  return list
    .map((raw): OutOfStockItem | null => {
      const l = obj(raw);
      if (!l) return null;
      const title = str(l.title) ?? str(l.productTitle) ?? str(l.name);
      if (!title) return null;
      return {
        title,
        variantTitle: str(l.variantTitle),
        requested: num(l.requested) ?? num(l.quantity) ?? num(l.requestedQty),
        available: num(l.available) ?? num(l.availableQty) ?? num(l.stock),
      };
    })
    .filter((x): x is OutOfStockItem => x !== null);
}

export function classifyPlaceOrderError(err: unknown): PlaceOrderProblem {
  const api = asApiError(err);
  const message = friendlyError(err);
  if (!api) return { kind: 'OTHER', message };
  switch (api.code) {
    case 'PRICE_CHANGED':
      return {
        kind: 'PRICE_CHANGED',
        message: 'Prices in your cart changed since you last looked. Please review the new total and confirm again.',
        newTotalPaise: newTotalFromDetails(api.details),
      };
    case 'OUT_OF_STOCK':
      return {
        kind: 'OUT_OF_STOCK',
        message: api.message || 'Some items in your cart are no longer available in the quantity you selected.',
        items: outOfStockItemsFromDetails(api.details),
      };
    case 'COD_UNAVAILABLE':
      return { kind: 'COD_UNAVAILABLE', message: api.message || 'Cash on Delivery is not available for this order. Please pay online.' };
    case 'COUPON_INVALID':
      return { kind: 'COUPON_INVALID', message: api.message || 'The coupon on your cart can no longer be applied.' };
    case 'CART_EMPTY':
      return { kind: 'CART_EMPTY', message: 'Your cart is empty. Add items to your cart to place an order.' };
    default:
      if (api.status === 404 && /address/i.test(api.message)) return { kind: 'ADDRESS', message: 'That delivery address no longer exists. Please choose another.' };
      return { kind: 'OTHER', message };
  }
}
