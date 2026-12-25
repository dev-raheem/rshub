import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Alert, Platform } from 'react-native';

import { api } from './api';
import { getJSON, KEYS, remove, setJSON } from './storage';

/** Remote push is unavailable in Expo Go on Android (SDK 53+); a development build is required. */
export const pushSupported =
  (Platform.OS === 'ios' || Platform.OS === 'android') &&
  !(Platform.OS === 'android' && Constants.executionEnvironment === ExecutionEnvironment.StoreClient);

let handlerSet = false;
export function configureNotificationHandler() {
  if (handlerSet || Platform.OS === 'web') return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('default', {
    name: 'Order updates',
    // eslint-disable-next-line import/namespace -- re-exported via `export *`, verified in build/index.d.ts
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: '#1E4DD8',
  });
}

function askWithExplanation(): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      'Stay updated on your orders',
      'Allow notifications to get delivery updates, payment confirmations and replies from RSHUB support. You can turn them off any time in Settings.',
      [
        { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Allow', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/**
 * Called after sign-in: explains why, requests permission (once), obtains the native FCM/APNs
 * device token (getDevicePushTokenAsync — our backend sends via FCM/APNs directly, not Expo's
 * push service) and registers it with POST /notifications/devices.
 */
export async function registerForPush(opts: { prompt: boolean }): Promise<void> {
  if (!pushSupported || !Device.isDevice) return;
  try {
    await ensureChannel();
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') {
      const asked = await getJSON<boolean>(KEYS.pushAsked, false);
      if (asked || !opts.prompt) return;
      await setJSON(KEYS.pushAsked, true);
      if (!(await askWithExplanation())) return;
      ({ status } = await Notifications.requestPermissionsAsync());
      if (status !== 'granted') return;
    }
    const device = await Notifications.getDevicePushTokenAsync();
    const token = typeof device.data === 'string' ? device.data : JSON.stringify(device.data);
    await api.post('/notifications/devices', { token, platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID' });
    await setJSON(KEYS.pushToken, token);
  } catch (e) {
    if (__DEV__) console.warn('[push] registration skipped:', e instanceof Error ? e.message : e);
  }
}

/** Called before sign-out while the bearer token is still valid. */
export async function unregisterPush(): Promise<void> {
  const token = await getJSON<string | null>(KEYS.pushToken, null);
  if (!token) return;
  try {
    await api.del('/notifications/devices', { token });
  } catch {
    // token is cleaned up server-side when FCM reports it invalid
  }
  await remove(KEYS.pushToken);
}
