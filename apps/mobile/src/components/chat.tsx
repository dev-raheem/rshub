import type { AiChatResponse, ProductCard as ProductCardData } from '@rshub/shared';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api, ApiError, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { colors, fonts, radii, spacing } from '@/lib/theme';

import { ProductCard } from './product-card';
import { Button } from './ui/button';
import { Icon, type IconName } from './ui/icon';
import { Chip } from './ui/misc';
import { Text } from './ui/text';

interface Msg {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  products?: ProductCardData[];
  escalation?: boolean;
}

let seq = 0;
const nextId = () => `m${Date.now()}_${seq++}`;

/** Chat UI for the AI assistants (POST /ai/shopping/chat and /ai/support/chat). */
export function AiChat({
  endpoint,
  intro,
  suggestions,
  icon,
}: {
  endpoint: '/ai/shopping/chat' | '/ai/support/chat';
  intro: string;
  suggestions: string[];
  icon: IconName;
}) {
  const [messages, setMessages] = useState<Msg[]>([{ id: 'intro', role: 'assistant', text: intro }]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const conversationId = useRef<string | undefined>(undefined);

  const send = async (raw: string) => {
    const message = raw.trim();
    if (!message || busy) return;
    haptic.tap();
    setText('');
    setMessages((m) => [...m, { id: nextId(), role: 'user', text: message }]);
    setBusy(true);
    try {
      const res = await api.post<AiChatResponse>(endpoint, { message, conversationId: conversationId.current }, { timeoutMs: 90_000 });
      conversationId.current = res.conversationId;
      setMessages((m) => [...m, { id: nextId(), role: 'assistant', text: res.reply, products: res.products, escalation: res.escalationSuggested }]);
    } catch (e) {
      const notConfigured = e instanceof ApiError && (e.code === 'INTEGRATION_NOT_CONFIGURED' || e.status === 503);
      setMessages((m) => [
        ...m,
        {
          id: nextId(),
          role: 'error',
          text: notConfigured ? 'The AI assistant is not available right now. Please try again later or contact support.' : errorMessage(e),
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const data = [...messages].reverse();

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}>
        <FlatList
          inverted
          data={data}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            busy ? (
              <View style={[styles.bubble, styles.bot, { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }]}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text variant="small" color={colors.textMuted}>
                  Thinking…
                </Text>
              </View>
            ) : undefined
          }
          renderItem={({ item }) => <Bubble msg={item} icon={icon} />}
        />
        {messages.length <= 1 ? (
          <View style={styles.suggestions}>
            {suggestions.map((s) => (
              <Chip key={s} label={s} onPress={() => void send(s)} />
            ))}
          </View>
        ) : null}
        <View style={styles.composer}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Type your message"
            placeholderTextColor={colors.textSubtle}
            multiline
            maxLength={2000}
            style={styles.input}
            accessibilityLabel="Message"
            maxFontSizeMultiplier={1.5}
          />
          <Pressable
            onPress={() => void send(text)}
            disabled={!text.trim() || busy}
            style={[styles.send, (!text.trim() || busy) && { opacity: 0.4 }]}
            accessibilityRole="button"
            accessibilityLabel="Send message">
            <Icon name="send" size={18} color={colors.white} />
          </Pressable>
        </View>
        <Text variant="tiny" color={colors.textSubtle} center style={{ paddingBottom: spacing.xs }}>
          AI answers can be wrong. Prices and stock shown on product cards are live.
        </Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Bubble({ msg, icon }: { msg: Msg; icon: IconName }) {
  if (msg.role === 'user') {
    return (
      <View style={[styles.bubble, styles.user]}>
        <Text variant="body" color={colors.white}>
          {msg.text}
        </Text>
      </View>
    );
  }
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
        <View style={[styles.avatar, msg.role === 'error' && { backgroundColor: colors.dangerLight }]}>
          <Icon name={msg.role === 'error' ? 'alert' : icon} size={14} color={msg.role === 'error' ? colors.danger : colors.white} />
        </View>
        <View style={[styles.bubble, styles.bot, msg.role === 'error' && { backgroundColor: colors.dangerLight }]}>
          <Text variant="body" color={msg.role === 'error' ? colors.danger : colors.text}>
            {msg.text}
          </Text>
        </View>
      </View>
      {msg.products?.length ? (
        <FlatList
          horizontal
          data={msg.products}
          keyExtractor={(p) => p.id}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: spacing.sm, paddingLeft: 36 }}
          renderItem={({ item }) => <ProductCard product={item} width={150} />}
        />
      ) : null}
      {msg.escalation ? (
        <View style={{ paddingLeft: 36 }}>
          <Button title="View my support tickets" size="sm" variant="secondary" icon="chat" onPress={() => router.push('/support')} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: { maxWidth: '82%', borderRadius: radii.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
  user: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: radii.xs },
  bot: { alignSelf: 'flex-start', backgroundColor: colors.white, borderBottomLeftRadius: radii.xs },
  avatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    minHeight: 44,
    backgroundColor: colors.gray[100],
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingTop: 12,
    paddingBottom: 12,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
  },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
