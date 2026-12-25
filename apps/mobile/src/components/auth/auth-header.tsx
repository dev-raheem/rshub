import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { toAppHref } from '@/lib/links';
import { colors, radii, spacing } from '@/lib/theme';

export function AuthHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={styles.wrap}>
      <Image source={require('../../../assets/images/logo-mark.png')} style={styles.logo} accessibilityLabel="RSHUB" />
      <Text variant="h1" accessibilityRole="header">
        {title}
      </Text>
      <Text variant="body" color={colors.textMuted}>
        {subtitle}
      </Text>
    </View>
  );
}

/**
 * Only same-app paths are honoured as a post-sign-in destination: a single leading "/", no scheme,
 * protocol-relative "//" or backslash tricks, and the path must map to a known app route.
 */
export function safeNext(redirect?: string): string | null {
  if (!redirect || typeof redirect !== 'string') return null;
  if (!/^\/(?![/\\])/.test(redirect) || /[\\\s]/.test(redirect)) return null;
  return toAppHref(redirect);
}

export function finishAuth(router: { canGoBack: () => boolean; back: () => void; replace: (h: string) => void }, redirect?: string) {
  // An explicit redirect (e.g. "Sign in to checkout") replaces the sign-in modal with that screen;
  // otherwise return to the screen underneath (an AuthGate re-renders signed in).
  const next = safeNext(redirect);
  if (next) router.replace(next);
  else if (router.canGoBack()) router.back();
  else router.replace('/');
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs, marginBottom: spacing.xxl },
  logo: { width: 48, height: 48, borderRadius: radii.md, marginBottom: spacing.md },
});
