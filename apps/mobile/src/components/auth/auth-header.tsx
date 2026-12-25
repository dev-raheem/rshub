import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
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

export function finishAuth(router: { canGoBack: () => boolean; back: () => void; replace: (h: string) => void }, redirect?: string) {
  if (router.canGoBack()) router.back();
  else router.replace(redirect && redirect.startsWith('/') ? redirect : '/');
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs, marginBottom: spacing.xxl },
  logo: { width: 48, height: 48, borderRadius: radii.md, marginBottom: spacing.md },
});
