import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY = 'rshub.session.token';
let memoryToken: string | null = null;
let loaded = false;

/** The bearer token lives in the OS keychain/keystore (expo-secure-store); cached in memory. */
export const sessionStore = {
  async load(): Promise<string | null> {
    if (loaded) return memoryToken;
    try {
      memoryToken = Platform.OS === 'web' ? null : await SecureStore.getItemAsync(KEY);
    } catch {
      memoryToken = null;
    }
    loaded = true;
    return memoryToken;
  },
  get(): string | null {
    return memoryToken;
  },
  async set(token: string): Promise<void> {
    memoryToken = token;
    loaded = true;
    if (Platform.OS !== 'web') await SecureStore.setItemAsync(KEY, token);
  },
  async clear(): Promise<void> {
    memoryToken = null;
    loaded = true;
    if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(KEY).catch(() => undefined);
  },
};
