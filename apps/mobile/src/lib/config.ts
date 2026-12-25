import { Platform } from 'react-native';

/**
 * API origin. Set EXPO_PUBLIC_API_URL (see .env.example). In development the defaults reach a
 * locally running API from the Android emulator (10.0.2.2 is the host loopback) or iOS simulator.
 */
function defaultApiUrl(): string {
  return Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://localhost:4000';
}

export const API_ORIGIN = (process.env.EXPO_PUBLIC_API_URL || defaultApiUrl()).replace(/\/+$/, '');
export const API_BASE = `${API_ORIGIN}/api/v1`;

/** Public website (used for share links and legal pages). */
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL || 'https://rshub.in').replace(/\/+$/, '');

/**
 * Media URLs produced by a local API point at http://localhost:4000/... which an emulator cannot
 * reach. Rewrite loopback origins to the configured API origin; leave everything else untouched.
 */
export function mediaUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (url.startsWith('/')) return `${API_ORIGIN}${url}`;
  return url.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, API_ORIGIN);
}
