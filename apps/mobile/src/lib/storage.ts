import AsyncStorage from '@react-native-async-storage/async-storage';

export const KEYS = {
  onboarded: 'rshub.onboarded.v1',
  guestCart: 'rshub.guestCart.v1',
  guestCoupon: 'rshub.guestCoupon.v1',
  cachedUser: 'rshub.user.v1',
  pushAsked: 'rshub.pushAsked.v1',
  pushToken: 'rshub.pushToken.v1',
  recentSearches: 'rshub.recentSearches.v1',
  pincode: 'rshub.pincode.v1',
} as const;

export async function getJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function setJSON(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full / unavailable — non-fatal
  }
}

export async function remove(key: string): Promise<void> {
  await AsyncStorage.removeItem(key).catch(() => undefined);
}
