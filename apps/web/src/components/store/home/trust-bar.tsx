import { formatINR } from '@rshub/shared';
import { Banknote, RotateCcw, ShieldCheck, Truck } from 'lucide-react';
import type { PublicSettings } from '../lib/types';

/** Trust promises driven by platform settings (never hardcoded numbers). */
export function TrustBar({ settings }: { settings: PublicSettings | null }) {
  const items = [
    settings && {
      icon: Truck,
      title: settings.freeShippingThresholdPaise > 0 ? `Free delivery over ${formatINR(settings.freeShippingThresholdPaise)}` : 'Free delivery',
      text: 'On eligible orders across India',
    },
    settings?.codEnabled && { icon: Banknote, title: 'Cash on Delivery', text: 'Pay when your order arrives' },
    settings && {
      icon: RotateCcw,
      title: `Easy ${settings.returnWindowDays}-day returns`,
      text: 'On returnable products',
    },
    { icon: ShieldCheck, title: 'Secure payments', text: 'UPI, cards and net banking' },
  ].filter(Boolean) as { icon: typeof Truck; title: string; text: string }[];

  return (
    <section aria-label="Why shop on RSHUB" className="rounded-2xl border border-gray-100 bg-white">
      <ul className="grid grid-cols-2 divide-gray-100 lg:grid-cols-4 lg:divide-x">
        {items.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex items-center gap-3 p-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Icon className="size-5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-sm leading-tight font-semibold text-navy-900">{title}</span>
              <span className="mt-0.5 block text-xs text-gray-500">{text}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
