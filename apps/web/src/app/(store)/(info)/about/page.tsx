import { BadgeCheck, HandCoins, RotateCcw, ShieldCheck, Store, Truck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { InfoHeader, Section } from '@/components/store/info/prose';
import { configured } from '@/components/store/info/settings-text';
import { ROUTES } from '@/components/store/lib/routes';
import { loadPublicSettings } from '@/components/store/lib/server-data';

export const metadata: Metadata = {
  title: 'About RSHUB',
  description:
    'RSHUB is a multi-vendor marketplace for India: thousands of products from verified sellers, with Cash on Delivery, easy returns and secure payments.',
  alternates: { canonical: '/about' },
};

const PILLARS = [
  {
    icon: BadgeCheck,
    title: 'Verified sellers',
    text: 'Every seller completes KYC (PAN, bank and GST details) and is reviewed before they can list products.',
  },
  {
    icon: ShieldCheck,
    title: 'Secure payments',
    text: 'UPI, cards and net banking are processed by a PCI-DSS compliant payment gateway. We never store card numbers.',
  },
  {
    icon: HandCoins,
    title: 'Cash on Delivery',
    text: 'Pay when your order arrives, on eligible products and PIN codes.',
  },
  {
    icon: RotateCcw,
    title: 'Easy returns',
    text: 'Request a return from your orders page within the return window shown on each product.',
  },
  {
    icon: Truck,
    title: 'Delivery across India',
    text: 'Check delivery time and COD for your PIN code on any product page before you buy.',
  },
  {
    icon: Store,
    title: 'Built for sellers',
    text: 'Small businesses and brands can reach customers nationwide with transparent fees and regular settlements.',
  },
];

export default async function AboutPage() {
  const settings = await loadPublicSettings();
  const entity = configured(settings?.legalEntity.name);
  return (
    <>
      <InfoHeader
        eyebrow="Har Zaroorat, Ek Hi Hub!"
        title="About RSHUB"
        intro="RSHUB is an online marketplace that brings together trusted Indian sellers and brands in one place, so you can shop for everything you need with confidence."
      />
      <Section title="What we do">
        <p>
          From mobiles and electronics to fashion, home, beauty and daily groceries, RSHUB lets
          independent sellers list their products and reach shoppers across India. We provide the
          storefront, payments, order tracking, customer support and buyer protection; sellers bring
          their products and expertise.
        </p>
        <p>
          RSHUB acts as an intermediary marketplace under the Consumer Protection (E-Commerce)
          Rules, 2020. Each product page shows who sells it, the country of origin and the return
          policy, so you always know what you are buying and from whom.
        </p>
      </Section>
      <ul className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {PILLARS.map(({ icon: Icon, title, text }) => (
          <li key={title} className="rounded-2xl border border-gray-100 bg-gray-50/60 p-4">
            <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Icon className="size-5" aria-hidden />
            </span>
            <p className="mt-3 font-semibold text-navy-900">{title}</p>
            <p className="mt-1 text-sm text-gray-600">{text}</p>
          </li>
        ))}
      </ul>
      <Section title="Sell with us">
        <p>
          Have products to sell? <Link href={ROUTES.sell}>Become an RSHUB seller</Link> and manage
          your catalogue, orders and payouts from the seller dashboard.
        </p>
      </Section>
      {entity && (
        <Section title="Company information">
          <p>
            RSHUB is operated by <strong>{entity}</strong>
            {configured(settings?.legalEntity.address) ? `, ${settings!.legalEntity.address}` : ''}.
          </p>
        </Section>
      )}
    </>
  );
}
