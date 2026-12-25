import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Switch, View } from 'react-native';

import { AuthGate } from '@/components/auth-gate';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import { Screen } from '@/components/ui/screen';
import { InlineError } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { api, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { qk } from '@/lib/query-keys';
import { colors, spacing } from '@/lib/theme';
import { useAuth } from '@/providers/auth';

export default function PrivacyScreen() {
  return (
    <AuthGate>
      <Privacy />
    </AuthGate>
  );
}

function Privacy() {
  const { user, setUser } = useAuth();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const toggle = useMutation({
    mutationFn: (personalizationEnabled: boolean) => api.put<{ personalizationEnabled: boolean }>('/me/privacy', { personalizationEnabled }),
    onSuccess: (res) => {
      haptic.success();
      if (user) setUser({ ...user, personalizationEnabled: res.personalizationEnabled });
      void qc.invalidateQueries({ queryKey: qk.forYou });
      void qc.invalidateQueries({ queryKey: qk.recentlyViewed });
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const clear = useMutation({
    mutationFn: () => api.del('/me/history'),
    onSuccess: () => {
      haptic.success();
      setNotice('Your browsing history has been cleared.');
      void qc.invalidateQueries({ queryKey: qk.recentlyViewed });
      void qc.invalidateQueries({ queryKey: qk.forYou });
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const request = useMutation({
    mutationFn: (type: 'DELETE' | 'EXPORT') => api.post<{ id: string; status: string }>('/me/data-requests', { type }),
    onSuccess: (_r, type) => {
      haptic.success();
      setNotice(
        type === 'DELETE'
          ? 'We have received your account deletion request. Our team will process it and email you. Orders and invoices are kept as required by Indian law.'
          : 'We have received your data export request. You will get an email when it is ready.',
      );
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const enabled = user?.personalizationEnabled ?? true;

  return (
    <Screen scroll>
      <InlineError message={error} />
      {notice ? (
        <Card style={{ backgroundColor: colors.successLight, marginBottom: spacing.md }}>
          <Text variant="body">{notice}</Text>
        </Card>
      ) : null}
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <Text variant="h3">Personalised recommendations</Text>
            <Text variant="small" color={colors.textMuted}>
              Use what you view and buy to suggest products. Turning this off also deletes your viewing history.
            </Text>
          </View>
          <Switch
            value={enabled}
            disabled={toggle.isPending}
            onValueChange={(v) => {
              setError(null);
              toggle.mutate(v);
            }}
            trackColor={{ true: colors.primary, false: colors.gray[300] }}
            accessibilityLabel="Personalised recommendations"
          />
        </View>
      </Card>
      <Card style={{ marginTop: spacing.md }}>
        <Text variant="h3">Browsing history</Text>
        <Text variant="small" color={colors.textMuted} style={{ marginBottom: spacing.md }}>
          Remove your recently viewed products and the signals used for recommendations.
        </Text>
        <Button
          title="Clear browsing history"
          variant="outline"
          loading={clear.isPending}
          onPress={() =>
            Alert.alert('Clear browsing history?', 'This cannot be undone.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Clear', style: 'destructive', onPress: () => clear.mutate() },
            ])
          }
        />
      </Card>
      <Card style={{ marginTop: spacing.md }}>
        <Text variant="h3">Your data</Text>
        <Text variant="small" color={colors.textMuted} style={{ marginBottom: spacing.md }}>
          Under the Digital Personal Data Protection Act, 2023 you can request a copy of your data or ask us to delete your account.
        </Text>
        <Button title="Request a copy of my data" variant="secondary" loading={request.isPending && request.variables === 'EXPORT'} onPress={() => request.mutate('EXPORT')} />
        <Button
          title="Delete my account"
          variant="danger"
          style={{ marginTop: spacing.sm }}
          loading={request.isPending && request.variables === 'DELETE'}
          onPress={() =>
            Alert.alert(
              'Delete your RSHUB account?',
              'Your profile, addresses, wishlist and history will be permanently deleted after review. Orders and invoices are retained for legal and tax purposes.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Request deletion', style: 'destructive', onPress: () => request.mutate('DELETE') },
              ],
            )
          }
        />
      </Card>
    </Screen>
  );
}
