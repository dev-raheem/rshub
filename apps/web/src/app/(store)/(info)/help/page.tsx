import { CreditCard, Package, RotateCcw, Truck, User } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { FaqGroup } from '@/components/store/info/faq';
import { InfoHeader } from '@/components/store/info/prose';
import { policyFacts } from '@/components/store/info/settings-text';
import { ROUTES } from '@/components/store/lib/routes';
import { loadPublicSettings } from '@/components/store/lib/server-data';

export const metadata: Metadata = {
  title: 'Help centre & FAQ',
  description:
    'Answers about orders, delivery, payments, Cash on Delivery, returns, refunds and your RSHUB account.',
  alternates: { canonical: '/help' },
};

const TOPICS = [
  { id: 'orders', label: 'Orders', icon: Package },
  { id: 'delivery', label: 'Delivery', icon: Truck },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'returns', label: 'Returns & refunds', icon: RotateCcw },
  { id: 'account', label: 'Account', icon: User },
];

export default async function HelpPage() {
  const f = policyFacts(await loadPublicSettings());

  return (
    <>
      <InfoHeader
        title="Help centre"
        intro="Find quick answers below. For anything about a specific order, open it from My Orders."
      />
      <nav
        aria-label="Help topics"
        className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
      >
        {TOPICS.map(({ id, label, icon: Icon }) => (
          <a
            key={id}
            href={`#${id}`}
            className="flex flex-col items-center gap-2 rounded-2xl border border-gray-100 p-4 text-center text-sm font-semibold text-navy-900 transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-card"
          >
            <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Icon className="size-5" aria-hidden />
            </span>
            {label}
          </a>
        ))}
      </nav>

      <FaqGroup
        id="orders"
        title="Orders"
        items={[
          {
            q: 'How do I track my order?',
            a: (
              <>
                Go to <Link href={ROUTES.orders}>My Orders</Link> and open the order. You will see
                each step from confirmation to delivery, and the courier tracking number once it
                ships. We also send updates by email and notification.
              </>
            ),
          },
          {
            q: 'Can I cancel my order?',
            a: (
              <>
                Yes, until the seller ships it. Open the order and choose Cancel. See the{' '}
                <Link href="/cancellation-policy">Cancellation Policy</Link> for details.
              </>
            ),
          },
          {
            q: 'Why was my order split into multiple shipments?',
            a: 'Products from different sellers are packed and shipped separately, so you may receive them on different days. Each shipment can be tracked on its own.',
          },
          {
            q: 'Where can I find my invoice?',
            a: 'Tax invoices are issued by the seller and can be downloaded from the order details page once the order is confirmed.',
          },
        ]}
      />

      <FaqGroup
        id="delivery"
        title="Delivery"
        items={[
          {
            q: 'How much does delivery cost?',
            a: f.freeShipping
              ? `Delivery is free on ${f.freeShipping}. Below that, a delivery fee of ${f.shippingFee} applies, which is shown in your cart before you pay.`
              : 'Any delivery fee is shown in your cart before you pay.',
          },
          {
            q: 'How long will delivery take?',
            a: 'Enter your PIN code on a product page to see the estimated delivery time and whether Cash on Delivery is available for your location.',
          },
          {
            q: 'Do you deliver to my PIN code?',
            a: 'Use the delivery check on any product page, or set your PIN code from the "Deliver to" button in the header.',
          },
        ]}
      />

      <FaqGroup
        id="payments"
        title="Payments"
        items={[
          {
            q: 'Which payment methods can I use?',
            a: (
              <>
                {f.onlinePayments === false
                  ? 'Online payments are being set up. '
                  : 'UPI, credit and debit cards, net banking and wallets through our secure payment partner. '}
                {f.codEnabled ? 'Cash on Delivery is available on eligible orders.' : ''} See{' '}
                <Link href="/payments">Payments</Link>.
              </>
            ),
          },
          {
            q: 'Is Cash on Delivery available?',
            a: f.codEnabled
              ? `Yes, on eligible products and PIN codes${f.codMax ? ` for orders up to ${f.codMax}` : ''}${f.codFee ? `. A COD fee of ${f.codFee} applies` : ''}.`
              : 'Cash on Delivery is currently unavailable. Please pay online.',
          },
          {
            q: 'My payment failed but money was deducted. What now?',
            a: 'Failed payments are usually reversed automatically by your bank within 5–7 working days. If it is not, contact us with the order number.',
          },
        ]}
      />

      <FaqGroup
        id="returns"
        title="Returns & refunds"
        items={[
          {
            q: 'How do I return a product?',
            a: (
              <>
                Open the delivered order in <Link href={ROUTES.orders}>My Orders</Link> and choose
                Return
                {f.returnWindow
                  ? ` within ${f.returnWindow} of delivery (unless the product page says otherwise)`
                  : ''}
                . See the <Link href="/returns-policy">Returns Policy</Link>.
              </>
            ),
          },
          {
            q: 'When will I get my refund?',
            a: 'After the returned item passes a quality check, the refund is initiated to the original payment method. Banks usually credit it within 5–7 working days.',
          },
          {
            q: 'Are all products returnable?',
            a: 'No. Each product page shows whether it is returnable and its return window. Some items, such as innerwear or perishables, may not be returnable for hygiene reasons.',
          },
        ]}
      />

      <FaqGroup
        id="account"
        title="Account"
        items={[
          {
            q: 'How do I reset my password?',
            a: (
              <>
                Use <Link href="/forgot-password">Forgot password</Link> on the login page. We will
                email you a secure reset link.
              </>
            ),
          },
          {
            q: 'How do I delete my account or download my data?',
            a: (
              <>
                You can request a copy of your data or deletion of your account from your account
                settings. See our <Link href="/privacy">Privacy Policy</Link> for your rights.
              </>
            ),
          },
        ]}
      />
    </>
  );
}
