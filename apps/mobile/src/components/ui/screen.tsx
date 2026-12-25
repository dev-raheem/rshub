import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { type Edge, SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '@/lib/theme';

export interface ScreenProps {
  children: ReactNode;
  /** wrap children in a ScrollView */
  scroll?: boolean;
  /** pad content */
  padded?: boolean;
  /** safe-area edges to inset (screens under a native header only need the bottom edge) */
  edges?: Edge[];
  keyboard?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  footer?: ReactNode;
  style?: ViewStyle;
  contentStyle?: ViewStyle;
  background?: string;
}

/** Screen container: safe areas, optional scroll + pull-to-refresh, keyboard avoidance, sticky footer. */
export function Screen({
  children,
  scroll,
  padded = true,
  edges = ['bottom'],
  keyboard,
  refreshing,
  onRefresh,
  footer,
  style,
  contentStyle,
  background = colors.bg,
}: ScreenProps) {
  const pad = padded ? { padding: spacing.lg } : null;
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={[pad, { paddingBottom: spacing.xxxl }, contentStyle]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />
        ) : undefined
      }>
      {children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, pad, contentStyle]}>{children}</View>
  );
  const inner = (
    <>
      {body}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </>
  );
  return (
    <SafeAreaView edges={edges} style={[{ flex: 1, backgroundColor: background }, style]}>
      {keyboard ? (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
          {inner}
        </KeyboardAvoidingView>
      ) : (
        inner
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
