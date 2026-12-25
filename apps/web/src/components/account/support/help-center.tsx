import { formatINR } from '@rshub/shared';
import { ChevronDown, CreditCard, Headphones, LockKeyhole, MessageSquarePlus, Package, RotateCcw, ShieldCheck, Ticket, Truck, XCircle } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { SupportChat } from './support-chat';

/** Subset of GET /settings/public used by the help centre. */
export interface HelpSettings {
  freeShippingThresholdPaise: number;
  shippingFeePaise: number;
  codEnabled: boolean;
  codFeePaise: number;
  codMaxOrderPaise: number;
  returnWindowDays: number;
  grievanceOfficer?: { name: string; email: string; phone: string; address: string } | null;
  legalEntity?: { name: string; gstin: string; cin: string; address: string } | null;
}

const TOPICS: { href: string; title: string; text: string; Icon: typeof Package }[] = [
  { href: '/account/orders', title: 'Track my order', text: 'Live status, courier and AWB for every shipment', Icon: Truck },
  { href: '/account/orders', title: 'Cancel an order', text: 'Cancel items before they are shipped', Icon: XCircle },
  { href: '/account/returns', title: 'Returns & refunds', text: 'Request a return and follow your refund', Icon: RotateCcw },
  { href: '/account/orders', title: 'Payments & invoices', text: 'Retry payment and download GST invoices', Icon: CreditCard },
  { href: '/account/security', title: 'Login & security', text: 'Password, OTP and signed-in devices', Icon: LockKeyhole },
  { href: '/account/privacy', title: 'Privacy & data', text: 'Download your data or delete your account', Icon: ShieldCheck },
];

function faqs(s: HelpSettings | null): { q: string; a: ReactNode }[] {
  return [
    {
      q: 'How do I track my order?',
      a: (
        <>
          Open <Link href="/account/orders">My orders</Link> and select the order. Each shipment shows its tracking timeline, courier name, AWB number and a
          link to the courier’s tracking page once it has been shipped.
        </>
      ),
    },
    {
      q: 'Can I cancel my order?',
      a: (
        <>
          Yes, as long as the items haven’t been shipped. Go to the order in <Link href="/account/orders">My orders</Link>, choose <em>Cancel</em>, select the
          items and a reason. Prepaid amounts are refunded to the original payment method.
        </>
      ),
    },
    {
      q: 'How do returns work?',
      a: (
        <>
          {s && s.returnWindowDays > 0
            ? `Most products can be returned within ${s.returnWindowDays} days of delivery; the exact window is shown on each item. `
            : 'The return window for each item is shown on the order page. '}
          Choose <em>Return</em> on the delivered item, pick a reason and add photos if the item is damaged. Track progress in{' '}
          <Link href="/account/returns">Returns &amp; refunds</Link>.
        </>
      ),
    },
    {
      q: 'When will I get my refund?',
      a: 'Refunds start once a cancellation is confirmed or a returned item passes its quality check. Online payments go back to the original method, usually within 5–7 working days depending on your bank. Refund status is shown on the order page.',
    },
    {
      q: 'Is Cash on Delivery available?',
      a: s
        ? s.codEnabled
          ? `Yes, for eligible products and pincodes on orders up to ${formatINR(s.codMaxOrderPaise)}${s.codFeePaise > 0 ? `, with a COD fee of ${formatINR(s.codFeePaise)}` : ''}. Checkout tells you if COD isn’t available for your order.`
          : 'Cash on Delivery is currently paused. You can pay securely online with UPI, cards, net banking or wallets.'
        : 'Checkout shows whether Cash on Delivery is available for your address and order value.',
    },
    {
      q: 'What are the delivery charges?',
      a: s
        ? s.freeShippingThresholdPaise > 0
          ? `Delivery is free on orders of ${formatINR(s.freeShippingThresholdPaise)} or more. Below that, a delivery fee of ${formatINR(s.shippingFeePaise)} applies. The exact amount is always shown in your cart before you pay.`
          : 'The delivery fee, if any, is always shown in your cart before you pay.'
        : 'The delivery fee, if any, is always shown in your cart before you pay.',
    },
    {
      q: 'Is it safe to pay on RSHUB?',
      a: 'Online payments are processed by Razorpay over encrypted connections. RSHUB never stores your card details, and our team will never ask for your OTP, CVV or UPI PIN.',
    },
    {
      q: 'How do I get a GST invoice?',
      a: (
        <>
          Once a shipment is dispatched, a <em>Download invoice</em> button appears on the order in <Link href="/account/orders">My orders</Link>.
        </>
      ),
    },
  ];
}

export function HelpCenter({ settings }: { settings: HelpSettings | null }) {
  const officer = settings?.grievanceOfficer;
  return (
    <div className="pb-12">
      <section className="bg-gradient-to-br from-navy-900 via-navy-800 to-brand-800 text-white">
        <div className="container-page py-10 sm:py-14">
          <p className="text-sm font-semibold tracking-wide text-accent-300 uppercase">Help centre</p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">How can we help you today?</h1>
          <p className="mt-3 max-w-xl text-sm text-white/80 sm:text-base">
            Find quick answers, chat with our AI assistant, or talk to the RSHUB support team about any order.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/support/tickets/new">
                <MessageSquarePlus className="size-4" aria-hidden /> Raise a ticket
              </Link>
            </Button>
            <Button asChild variant="outline" className="border-white/30 bg-white/10 text-white hover:border-white hover:bg-white/20 hover:text-white">
              <Link href="/support/tickets">
                <Ticket className="size-4" aria-hidden /> My tickets
              </Link>
            </Button>
          </div>
        </div>
      </section>

      <div className="container-page -mt-6 sm:-mt-8">
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          {TOPICS.map(({ href, title, text, Icon }) => (
            <li key={title}>
              <Link
                href={href}
                className="flex h-full flex-col gap-3 rounded-2xl border border-gray-200/80 bg-white p-4 shadow-card transition-all hover:-translate-y-0.5 hover:shadow-card-hover sm:flex-row sm:items-center sm:p-5"
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span>
                  <span className="block text-sm font-bold text-navy-900 sm:text-base">{title}</span>
                  <span className="mt-0.5 block text-xs text-gray-500 sm:text-sm">{text}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>

        <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_420px]">
          <section aria-labelledby="faq-title">
            <h2 id="faq-title" className="mb-4 text-xl font-extrabold text-navy-900">
              Frequently asked questions
            </h2>
            <div className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-card">
              {faqs(settings).map((f) => (
                <details key={f.q} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm font-semibold text-navy-900 hover:bg-gray-50 [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <ChevronDown className="size-4 shrink-0 text-gray-400 transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="px-5 pb-4 text-sm leading-relaxed text-gray-600 [&_a]:font-semibold [&_a]:text-brand-600 [&_a:hover]:underline">{f.a}</div>
                </details>
              ))}
            </div>
          </section>

          <div className="space-y-6">
            <SupportChat />
            <section aria-labelledby="contact-title" className="rounded-2xl border border-gray-200/80 bg-white p-5 shadow-card">
              <h2 id="contact-title" className="flex items-center gap-2 font-bold text-navy-900">
                <Headphones className="size-5 text-brand-600" aria-hidden /> Still need help?
              </h2>
              <p className="mt-1 text-sm text-gray-600">Raise a ticket and our team will reply by email and in your RSHUB notifications.</p>
              <Button asChild variant="secondary" className="mt-4" fullWidth>
                <Link href="/support/tickets/new">Contact support</Link>
              </Button>
              {officer && officer.name && !/configure/i.test(officer.name) && (
                <div className="mt-5 border-t border-gray-100 pt-4 text-xs leading-relaxed text-gray-500">
                  <p className="font-semibold text-navy-800">Grievance Officer (Consumer Protection (E-Commerce) Rules, 2020)</p>
                  <p className="mt-1">{officer.name}</p>
                  {officer.email && (
                    <p>
                      <a href={`mailto:${officer.email}`} className="text-brand-600 hover:underline">
                        {officer.email}
                      </a>
                    </p>
                  )}
                  {officer.phone && <p>{officer.phone}</p>}
                  {officer.address && <p>{officer.address}</p>}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
