import type { Metadata, Viewport } from 'next';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';
import { Providers } from '@/components/providers';
import { siteUrl } from '@/lib/utils';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-jakarta', weight: ['500', '600', '700', '800'], display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl('/')),
  title: { default: 'RSHUB — Har Zaroorat, Ek Hi Hub! | Online Shopping India', template: '%s | RSHUB' },
  description:
    'Shop mobiles, electronics, fashion, home & kitchen, beauty, grocery and more at the best prices in India. Fast delivery, Cash on Delivery, easy returns and secure payments on RSHUB.',
  applicationName: 'RSHUB',
  keywords: ['online shopping', 'India', 'mobiles', 'electronics', 'fashion', 'deals', 'RSHUB'],
  openGraph: { type: 'website', siteName: 'RSHUB', locale: 'en_IN' },
  twitter: { card: 'summary_large_image' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: '#0A1633',
  width: 'device-width',
  initialScale: 1,
};

const orgJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'RSHUB',
  url: siteUrl('/'),
  logo: siteUrl('/brand/rshub-mark-512.png'),
  slogan: 'Har Zaroorat, Ek Hi Hub!',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en-IN" className={`${inter.variable} ${jakarta.variable}`}>
      <body className="flex min-h-screen flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:shadow-pop">
          Skip to content
        </a>
        <Providers>{children}</Providers>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }} />
      </body>
    </html>
  );
}
