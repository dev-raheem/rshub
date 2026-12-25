import { Text as RNText, type TextProps } from 'react-native';

import { colors, type as typeScale } from '@/lib/theme';

type Variant = keyof typeof typeScale;

export interface AppTextProps extends TextProps {
  variant?: Variant;
  color?: string;
  center?: boolean;
}

/** Text with the RSHUB type scale. Font scaling (dynamic type) stays enabled, capped for layout safety. */
export function Text({ variant = 'body', color = colors.text, center, style, ...rest }: AppTextProps) {
  return (
    <RNText
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={[typeScale[variant], { color }, center && { textAlign: 'center' }, style]}
    />
  );
}
