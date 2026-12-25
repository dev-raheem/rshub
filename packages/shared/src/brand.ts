/**
 * RSHUB brand system — single source of truth for names, colours and type.
 * Web (Tailwind theme), mobile (theme.ts) and transactional emails all read from here.
 */
export const BRAND = {
  name: 'RSHUB',
  tagline: 'Har Zaroorat, Ek Hi Hub!',
  apps: {
    web: 'RSHUB',
    customer: 'RSHUB Shopping',
    admin: 'RSHUB Admin',
    seller: 'RSHUB Seller',
  },
  colors: {
    /** Royal Blue — primary actions, links, navigation */
    royalBlue: '#1E4DD8',
    royalBlueDark: '#1538A8',
    royalBlueLight: '#E9EFFF',
    /** Vibrant Orange — buy/cart CTAs, deals, highlights */
    orange: '#FF7A1A',
    orangeDark: '#E5600A',
    orangeLight: '#FFF2E8',
    /** Dark Navy — headers, footers, text on light */
    navy: '#0A1633',
    navyLight: '#16264F',
    white: '#FFFFFF',
    success: '#12A150',
    warning: '#F5A524',
    danger: '#E5484D',
    gray: {
      50: '#F7F8FB',
      100: '#EEF1F6',
      200: '#DDE2EC',
      300: '#C3CAD9',
      400: '#8E97AB',
      500: '#667085',
      600: '#4A5468',
      700: '#344054',
      800: '#1D2939',
      900: '#101828',
    },
  },
  fonts: {
    heading: 'Plus Jakarta Sans',
    body: 'Inter',
  },
  currency: { code: 'INR', symbol: '₹', locale: 'en-IN' },
  country: 'IN',
} as const;

export type BrandColors = typeof BRAND.colors;
