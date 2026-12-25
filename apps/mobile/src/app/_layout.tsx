import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Onboarding } from '@/components/onboarding';
import { toAppHref } from '@/lib/links';
import { configureNotificationHandler } from '@/lib/push';
import { KEYS } from '@/lib/storage';
import { colors, fonts } from '@/lib/theme';
import { AuthProvider, useAuth } from '@/providers/auth';
import { QueryProvider } from '@/providers/query';

void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 250, fade: true });
configureNotificationHandler();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    'Inter-Regular': require('../../assets/fonts/Inter-Regular.ttf'),
    'Inter-Medium': require('../../assets/fonts/Inter-Medium.ttf'),
    'Inter-SemiBold': require('../../assets/fonts/Inter-SemiBold.ttf'),
    'Inter-Bold': require('../../assets/fonts/Inter-Bold.ttf'),
    'Jakarta-Bold': require('../../assets/fonts/PlusJakartaSans-Bold.ttf'),
    'Jakarta-ExtraBold': require('../../assets/fonts/PlusJakartaSans-ExtraBold.ttf'),
  });
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryProvider>
          <AuthProvider>
            <StatusBar style="dark" />
            <AppShell fontsReady={fontsLoaded || !!fontError} />
          </AuthProvider>
        </QueryProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** Deep-link notification taps: data.url (website-style path) or data.orderId. */
function useNotificationObserver(enabled: boolean) {
  useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;
    function open(n: Notifications.Notification) {
      const data = (n.request.content.data ?? {}) as Record<string, unknown>;
      const href =
        (typeof data.url === 'string' ? toAppHref(data.url) : null) ??
        (typeof data.orderId === 'string' ? `/account/orders/${data.orderId}` : null);
      if (href) router.push(href);
      Notifications.clearLastNotificationResponse();
    }
    try {
      const last = Notifications.getLastNotificationResponse();
      if (last?.notification) open(last.notification);
    } catch {
      // not supported in this runtime
    }
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification));
    return () => sub.remove();
  }, [enabled]);
}

function AppShell({ fontsReady }: { fontsReady: boolean }) {
  const { status } = useAuth();
  const [onboarded, setOnboarded] = useState<boolean | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(KEYS.onboarded)
      .then((v) => setOnboarded(v === '1'))
      .catch(() => setOnboarded(true));
  }, []);

  const ready = fontsReady && status !== 'loading' && onboarded !== null;
  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);
  useNotificationObserver(ready && !!onboarded);

  if (!ready) return null;
  if (!onboarded) {
    return (
      <Onboarding
        onDone={() => {
          void AsyncStorage.setItem(KEYS.onboarded, '1');
          setOnboarded(true);
        }}
      />
    );
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.white },
        headerTintColor: colors.navy,
        headerTitleStyle: { fontFamily: fonts.heading, fontSize: 17, color: colors.navy },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.bg },
      }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Home' }} />
      <Stack.Screen name="login" options={{ presentation: 'modal', title: 'Sign in' }} />
      <Stack.Screen name="register" options={{ presentation: 'modal', title: 'Create account' }} />
      <Stack.Screen name="forgot-password" options={{ presentation: 'modal', title: 'Reset password' }} />
      <Stack.Screen name="p/[slug]" options={{ title: '' }} />
      <Stack.Screen name="c/[slug]" options={{ title: '' }} />
      <Stack.Screen name="wishlist" options={{ title: 'Wishlist' }} />
      <Stack.Screen name="checkout" options={{ title: 'Checkout' }} />
      <Stack.Screen name="pay/[orderId]" options={{ title: 'Payment', gestureEnabled: false }} />
      <Stack.Screen name="orders/[id]/success" options={{ title: 'Order placed', headerBackVisible: false, gestureEnabled: false }} />
      <Stack.Screen name="account/orders/index" options={{ title: 'My orders' }} />
      <Stack.Screen name="account/orders/[id]" options={{ title: 'Order details' }} />
      <Stack.Screen name="account/returns" options={{ title: 'Returns' }} />
      <Stack.Screen name="account/return-request" options={{ title: 'Request a return', presentation: 'modal' }} />
      <Stack.Screen name="account/write-review" options={{ title: 'Write a review', presentation: 'modal' }} />
      <Stack.Screen name="account/addresses/index" options={{ title: 'Saved addresses' }} />
      <Stack.Screen name="account/addresses/edit" options={{ title: 'Address' }} />
      <Stack.Screen name="account/notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="account/privacy" options={{ title: 'Privacy & data' }} />
      <Stack.Screen name="account/profile" options={{ title: 'Profile & security' }} />
      <Stack.Screen name="support/index" options={{ title: 'Help & support' }} />
      <Stack.Screen name="support/chat" options={{ title: 'Support assistant' }} />
      <Stack.Screen name="support/tickets/new" options={{ title: 'New ticket' }} />
      <Stack.Screen name="support/tickets/[id]" options={{ title: 'Ticket' }} />
      <Stack.Screen name="assistant" options={{ title: 'Shopping assistant' }} />
    </Stack>
  );
}
