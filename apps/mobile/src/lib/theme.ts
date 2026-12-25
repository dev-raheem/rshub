import { BRAND } from '@rshub/shared';

const c = BRAND.colors;

export const colors = {
  primary: c.royalBlue,
  primaryDark: c.royalBlueDark,
  primaryLight: c.royalBlueLight,
  accent: c.orange,
  accentDark: c.orangeDark,
  accentLight: c.orangeLight,
  navy: c.navy,
  navyLight: c.navyLight,
  white: c.white,
  success: c.success,
  successLight: '#E7F6EE',
  warning: c.warning,
  warningLight: '#FEF6E7',
  danger: c.danger,
  dangerLight: '#FDECEC',
  gray: c.gray,
  bg: c.gray[50],
  surface: c.white,
  border: c.gray[200],
  text: c.gray[900],
  textMuted: c.gray[500],
  textSubtle: c.gray[400],
  overlay: 'rgba(10,22,51,0.55)',
} as const;

export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32, huge: 48 } as const;

export const radii = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, pill: 999 } as const;

export const fonts = {
  regular: 'Inter-Regular',
  medium: 'Inter-Medium',
  semibold: 'Inter-SemiBold',
  bold: 'Inter-Bold',
  heading: 'Jakarta-Bold',
  display: 'Jakarta-ExtraBold',
} as const;

/** Type scale. Font sizes scale with the OS text size setting (allowFontScaling is on by default). */
export const type = {
  display: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.4 },
  h1: { fontFamily: fonts.heading, fontSize: 22, lineHeight: 28, letterSpacing: -0.2 },
  h2: { fontFamily: fonts.heading, fontSize: 18, lineHeight: 24 },
  h3: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  bodyMedium: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20 },
  small: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  smallStrong: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16 },
  tiny: { fontFamily: fonts.medium, fontSize: 10, lineHeight: 14 },
  price: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22 },
} as const;

export const shadow = {
  card: {
    shadowColor: '#0A1633',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  raised: {
    shadowColor: '#0A1633',
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
} as const;

export const theme = { colors, spacing, radii, fonts, type, shadow };
export type Theme = typeof theme;
