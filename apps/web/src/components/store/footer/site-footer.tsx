import {
  Banknote,
  CreditCard,
  Landmark,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { cachedCopyrightYear } from '@/lib/cached';
import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import { ROUTES } from '../lib/routes';
import type { PublicSettings } from '../lib/types';
import { configured } from '../info/settings-text';
import { NewsletterForm } from './newsletter-form';

const COLUMNS: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: 'About RSHUB',
    links: [
      { label: 'About us', href: '/about' },
      { label: 'Contact us', href: '/contact' },
      { label: 'All categories', href: ROUTES.categories },
      { label: 'Brands', href: ROUTES.brands },
    ],
  },
  {
    title: 'Help',
    links: [
      { label: 'Payments', href: '/payments' },
      { label: 'Shipping', href: '/shipping-policy' },
      { label: 'Cancellation & Returns', href: '/cancellation-policy' },
      { label: 'FAQ', href: '/help' },
    ],
  },
  {
    title: 'Policy',
    links: [
      { label: 'Return Policy', href: '/returns-policy' },
      { label: 'Terms of Use', href: '/terms' },
      { label: 'Privacy', href: '/privacy' },
      { label: 'Grievance Redressal', href: '/grievance' },
      { label: 'Sitemap', href: '/sitemap.xml' },
    ],
  },
  {
    title: 'Sell on RSHUB',
    links: [
      { label: 'Start selling', href: ROUTES.sell },
      { label: 'Seller dashboard', href: ROUTES.sellerDashboard },
    ],
  },
];

const PAYMENT_BADGES = [
  { label: 'UPI', icon: Smartphone },
  { label: 'Credit & debit cards', icon: CreditCard },
  { label: 'Net banking', icon: Landmark },
  { label: 'Wallets', icon: Wallet },
  { label: 'Cash on Delivery', icon: Banknote },
];

function StoreLink({ href, store }: { href: string; store: 'Android' | 'iOS' }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 transition-colors hover:border-white/30 hover:bg-white/10"
    >
      <Smartphone className="size-5 text-accent-400" aria-hidden />
      <span className="leading-tight">
        <span className="block text-[0.65rem] text-gray-400">Get it for</span>
        <span className="block text-sm font-semibold text-white">{store}</span>
      </span>
    </a>
  );
}

const copyrightYear = cachedCopyrightYear;

/** Dark Navy storefront footer: link columns, newsletter, payments, app links and legal entity. */
export async function SiteFooter({ settings }: { settings: PublicSettings | null }) {
  const androidUrl = process.env.NEXT_PUBLIC_ANDROID_URL;
  const iosUrl = process.env.NEXT_PUBLIC_IOS_URL;
  // settings not yet configured by the admin carry "(configure ...)" placeholders: never show those
  const legal = settings
    ? {
        name: configured(settings.legalEntity.name),
        address: configured(settings.legalEntity.address),
        gstin: configured(settings.legalEntity.gstin),
        cin: configured(settings.legalEntity.cin),
      }
    : null;
  const officer = settings
    ? {
        name: configured(settings.grievanceOfficer.name),
        email: configured(settings.grievanceOfficer.email),
      }
    : null;
  const year = await copyrightYear();

  return (
    <footer className="mt-16 bg-navy-900 text-gray-300" aria-labelledby="footer-heading">
      <h2 id="footer-heading" className="sr-only">
        Footer
      </h2>
      <div className="container-page grid gap-10 py-12 lg:grid-cols-[1.3fr_2fr]">
        <div className="max-w-md">
          <Logo theme="dark" showTagline />
          <p className="mt-4 text-sm leading-relaxed text-gray-400">
            RSHUB is India&apos;s multi-vendor marketplace for everything you need, from mobiles and
            fashion to groceries and home essentials, sold by verified sellers and delivered to your
            door.
          </p>
          <div className="mt-6">
            <p className="text-sm font-semibold text-white">Get deals in your inbox</p>
            <p className="mt-0.5 mb-3 text-xs text-gray-400">
              New launches, offers and festive sales. Unsubscribe any time.
            </p>
            <NewsletterForm />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
          {COLUMNS.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <p className="text-sm font-semibold text-white">{col.title}</p>
              <ul className="mt-3 space-y-2.5">
                {col.links.map((l) => (
                  <li key={l.href}>
                    <Link
                      prefetch={false}
                      href={l.href}
                      className="text-sm text-gray-400 transition-colors hover:text-white"
                    >
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
          <div className="col-span-2 sm:col-span-4">
            <p className="text-sm font-semibold text-white">Contact</p>
            <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-gray-400">
              <li>
                <Link prefetch={false} href="/contact" className="inline-flex items-center gap-1.5 hover:text-white">
                  <Phone className="size-4" aria-hidden /> Customer support
                </Link>
              </li>
              {officer?.email && (
                <li>
                  <a
                    href={`mailto:${officer.email}`}
                    className="inline-flex items-center gap-1.5 hover:text-white"
                  >
                    <Mail className="size-4" aria-hidden /> {officer.email}
                  </a>
                </li>
              )}
              {legal?.address && (
                <li className="inline-flex items-start gap-1.5">
                  <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden /> {legal.address}
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="container-page flex flex-col gap-6 py-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="mb-2 text-xs font-semibold tracking-wider text-gray-400 uppercase">
              We accept
            </p>
            <ul className="flex flex-wrap gap-2">
              {PAYMENT_BADGES.map(({ label, icon: Icon }) => (
                <li
                  key={label}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-gray-200"
                >
                  <Icon className="size-3.5 text-accent-400" aria-hidden /> {label}
                </li>
              ))}
              <li className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-gray-200">
                <ShieldCheck className="size-3.5 text-success-500" aria-hidden /> 100% secure
                payments
              </li>
            </ul>
          </div>
          {(androidUrl || iosUrl) && (
            <div>
              <p className="mb-2 text-xs font-semibold tracking-wider text-gray-400 uppercase">
                RSHUB Shopping app
              </p>
              <div className="flex gap-2">
                {androidUrl && <StoreLink href={androidUrl} store="Android" />}
                {iosUrl && <StoreLink href={iosUrl} store="iOS" />}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-white/10 bg-navy-950">
        <div className="container-page flex flex-col gap-2 py-5 text-xs text-gray-500 md:flex-row md:items-center md:justify-between">
          <p>
            © {year} {legal?.name || 'RSHUB'}. All rights reserved.
            {legal?.gstin && <span> · GSTIN {legal.gstin}</span>}
            {legal?.cin && <span> · CIN {legal.cin}</span>}
          </p>
          <p>
            Grievance Officer:{' '}
            <Link
              prefetch={false}
              href="/grievance"
              className="text-gray-400 underline-offset-2 hover:text-white hover:underline"
            >
              {officer?.name ?? 'Grievance Redressal'}
            </Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
