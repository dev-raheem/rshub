import type React from 'react';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, type TextInputProps, View } from 'react-native';

import { colors, fonts, radii, spacing } from '@/lib/theme';

import { Icon, type IconName } from './icon';
import { Text } from './text';

export interface InputProps extends TextInputProps {
  ref?: React.Ref<React.ComponentRef<typeof TextInput>>;
  label?: string;
  error?: string | null;
  hint?: string;
  icon?: IconName;
  prefix?: string;
  secure?: boolean;
}

export function Input({ label, error, hint, icon, prefix, secure, style, onFocus, onBlur, ref, ...rest }: InputProps) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  return (
    <View style={styles.wrap}>
      {label ? (
        <Text variant="smallStrong" color={colors.gray[700]} style={styles.label}>
          {label}
        </Text>
      ) : null}
      <View
        style={[
          styles.field,
          { borderColor: error ? colors.danger : focused ? colors.primary : colors.border },
          rest.editable === false && { backgroundColor: colors.gray[100] },
        ]}>
        {icon ? <Icon name={icon} size={18} color={colors.textSubtle} /> : null}
        {prefix ? (
          <Text variant="bodyMedium" color={colors.textMuted}>
            {prefix}
          </Text>
        ) : null}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textSubtle}
          accessibilityLabel={rest.accessibilityLabel ?? label ?? rest.placeholder}
          accessibilityHint={error ?? hint}
          secureTextEntry={secure && hidden}
          maxFontSizeMultiplier={1.6}
          {...rest}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, style]}
        />
        {secure ? (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
            hitSlop={10}>
            <Icon name={hidden ? 'eye' : 'eyeOff'} size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text variant="small" color={colors.danger} style={styles.msg} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="small" color={colors.textMuted} style={styles.msg}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.lg },
  label: { marginBottom: spacing.xs + 2 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.white,
  },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text, paddingVertical: spacing.md },
  msg: { marginTop: spacing.xs },
});
