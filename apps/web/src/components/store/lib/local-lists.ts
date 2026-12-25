/**
 * Small persisted lists kept in the shopper's browser:
 *  - recently viewed product ids (guests; signed-in users use GET /me/recently-viewed)
 *  - recent search terms (header autocomplete)
 *  - the delivery PIN code chosen in the header
 * The pure list functions are unit tested; the storage wrappers never throw (private mode, quota).
 */

export const RECENTLY_VIEWED_KEY = 'rshub_recently_viewed';
export const RECENT_SEARCHES_KEY = 'rshub_recent_searches';
export const PINCODE_KEY = 'rshub_pincode';
export const PINCODE_EVENT = 'rshub:pincode';

/** Move `item` to the front, de-duplicated (case-insensitive for strings), capped at `max`. */
export function pushFront(list: readonly string[], item: string, max: number): string[] {
  const value = item.trim();
  if (!value) return [...list].slice(0, max);
  return [value, ...list.filter((x) => x.toLowerCase() !== value.toLowerCase())].slice(0, max);
}

export function sanitizeList(raw: unknown, max: number, maxLen = 120): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const x of raw) {
    if (typeof x !== 'string') continue;
    const t = x.trim().slice(0, maxLen);
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

export function isValidPincode(v: string): boolean {
  return /^[1-9]\d{5}$/.test(v.trim());
}

function read(key: string): unknown {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: silently skip */
  }
}

export const recentlyViewed = {
  max: 20,
  get(): string[] {
    return sanitizeList(read(RECENTLY_VIEWED_KEY), this.max, 64);
  },
  add(productId: string): void {
    write(RECENTLY_VIEWED_KEY, pushFront(this.get(), productId, this.max));
  },
};

export const recentSearches = {
  max: 6,
  get(): string[] {
    return sanitizeList(read(RECENT_SEARCHES_KEY), this.max);
  },
  add(term: string): void {
    write(RECENT_SEARCHES_KEY, pushFront(this.get(), term, this.max));
  },
  remove(term: string): void {
    write(RECENT_SEARCHES_KEY, this.get().filter((t) => t.toLowerCase() !== term.toLowerCase()));
  },
  clear(): void {
    write(RECENT_SEARCHES_KEY, []);
  },
};

export interface SavedPincode {
  pincode: string;
  /** e.g. "Delivery by Sat, 28 Dec" from the last serviceability check */
  label: string | null;
}

export const savedPincode = {
  get(): SavedPincode | null {
    const raw = read(PINCODE_KEY) as Partial<SavedPincode> | null;
    if (!raw || typeof raw.pincode !== 'string' || !isValidPincode(raw.pincode)) return null;
    return { pincode: raw.pincode, label: typeof raw.label === 'string' ? raw.label : null };
  },
  set(value: SavedPincode): void {
    write(PINCODE_KEY, value);
    window.dispatchEvent(new Event(PINCODE_EVENT));
  },
};
