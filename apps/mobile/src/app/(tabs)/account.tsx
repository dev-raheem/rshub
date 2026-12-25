import { BRAND } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon, type IconName } from '@/components/ui/icon';
import { Card, Divider, ListRow } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { api } from '@/lib/api';
import { WEB_URL } from '@/lib/config';
import { qk } from '@/lib/query-keys';
import { colors, radii, spacing } from '@/lib/theme';
import { useAuth } from '@/providers/auth';

export default function AccountScreen() {
  const { user, isAuthenticated, signOut } = useAuth();
  const unread = useQuery({
    queryKey: qk.unread,
    queryFn: () => api.get<{ count: number }>('/notifications/unread-count'),
    enabled: isAuthenticated,
  });

  const confirmLogout = () =>
    Alert.alert('Sign out?', 'You will need to sign in again to see your orders.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.navy }}>
      <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: spacing.huge }}>
        <LinearGradient colors={[colors.navy, colors.primaryDark]} style={styles.hero}>
          {isAuthenticated && user ? (
            <View style={styles.userRow}>
              <View style={styles.avatar}>
                <Text variant="h1" color={colors.white}>
                  {user.name.slice(0, 1).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="h2" color={colors.white} numberOfLines={1}>
                  {user.name}
                </Text>
                <Text variant="small" color={colors.gray[300]} numberOfLines={1}>
                  {user.email ?? user.phone}
                </Text>
              </View>
              <Pressable onPress={() => router.push('/account/profile')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Edit profile">
                <Icon name="edit" size={20} color={colors.white} />
              </Pressable>
            </View>
          ) : (
            <View>
              <Text variant="h1" color={colors.white}>
                Welcome to {BRAND.name}
              </Text>
              <Text variant="body" color={colors.gray[300]} style={{ marginTop: 4, marginBottom: spacing.lg }}>
                Sign in to track orders, save your wishlist and check out faster.
              </Text>
              <View style={{ flexDirection: 'row', gap: spacing.md }}>
                <Button title="Sign in" variant="accent" onPress={() => router.push('/login')} style={{ flex: 1 }} />
                <Button title="Create account" variant="outline" onPress={() => router.push('/register')} style={{ flex: 1 }} />
              </View>
            </View>
          )}
        </LinearGradient>

        <View style={styles.grid}>
          <Tile icon="box" label="Orders" onPress={() => router.push('/account/orders')} />
          <Tile icon="heart" label="Wishlist" onPress={() => router.push('/wishlist')} />
          <Tile icon="returns" label="Returns" onPress={() => router.push('/account/returns')} />
          <Tile icon="location" label="Addresses" onPress={() => router.push('/account/addresses')} />
        </View>

        <Card padded={false} style={styles.card}>
          <ListRow
            icon="bell"
            title="Notifications"
            subtitle="Order updates and offers"
            onPress={() => router.push('/account/notifications')}
            right={unread.data?.count ? <Badge label={String(unread.data.count)} tone="accent" /> : undefined}
          />
          <Divider style={{ marginLeft: 64 }} />
          <ListRow icon="sparkles" title="AI shopping assistant" subtitle="Find the right product in seconds" onPress={() => router.push('/assistant')} />
          <Divider style={{ marginLeft: 64 }} />
          <ListRow icon="help" title="Help & support" subtitle="Tickets and support chat" onPress={() => router.push('/support')} />
        </Card>

        <Card padded={false} style={styles.card}>
          <ListRow icon="person" title="Profile & security" onPress={() => router.push('/account/profile')} />
          <Divider style={{ marginLeft: 64 }} />
          <ListRow icon="shield" title="Privacy & data" subtitle="Personalisation, history, delete account" onPress={() => router.push('/account/privacy')} />
          <Divider style={{ marginLeft: 64 }} />
          <ListRow icon="info" title="Terms, policies & grievance officer" onPress={() => void WebBrowser.openBrowserAsync(`${WEB_URL}/terms`)} />
        </Card>

        {isAuthenticated ? (
          <Card padded={false} style={styles.card}>
            <ListRow icon="logout" title="Sign out" danger onPress={confirmLogout} />
          </Card>
        ) : null}

        <Text variant="tiny" color={colors.textSubtle} center style={{ marginTop: spacing.xl }}>
          {BRAND.apps.customer} v{Constants.expoConfig?.version ?? '1.0.0'} · {BRAND.tagline}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Tile({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={label}>
      <View style={styles.tileIcon}>
        <Icon name={icon} size={22} color={colors.primary} />
      </View>
      <Text variant="smallStrong">{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { padding: spacing.xl, paddingBottom: spacing.huge },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', gap: spacing.sm, marginHorizontal: spacing.lg, marginTop: -spacing.xxxl },
  tile: { flex: 1, backgroundColor: colors.white, borderRadius: radii.md, alignItems: 'center', paddingVertical: spacing.md, gap: spacing.xs, shadowColor: '#0A1633', shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  tileIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  card: { marginHorizontal: spacing.lg, marginTop: spacing.lg, overflow: 'hidden' },
});
