import { Banknote, CreditCard, Landmark, Lock, Smartphone, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import { InfoHeader, Section } from '@/components/store/info/prose';
import { policyFacts } from '@/components/store/info/settings-text';
import { loadPublicSettings } from '@/components/store/lib/server-data';

export const metadata: Metadata = {
  title: 'Payments',
  description:
    'Pay on RSHUB with UPI, cards, net banking, wallets or Cash on Delivery. Secure payments and easy refunds.',
  alternates: { canonical: '/payments' },
};

export default async function PaymentsPage() {
  const f = policyFacts(await loadPublicSettings());
  const methods = [
    {
      icon: Smartphone,
      label: 'UPI',
      text: 'Pay with any UPI app using your UPI ID or a QR code.',
      online: true,
    },
    {
      icon: CreditCard,
      label: 'Credit & debit cards',
      text: 'Visa, Mastercard, RuPay and more, with OTP authentication.',
      online: true,
    },
    { icon: Landmark, label: 'Net banking', text: 'All major Indian banks.', online: true },
    { icon: Wallet, label: 'Wallets', text: 'Popular mobile wallets.', online: true },
    ...(f.codEnabled
      ? [
          {
            icon: Banknote,
            label: 'Cash on Delivery',
            text: `Pay in cash when your order arrives${f.codMax ? `, for orders up to ${f.codMax}` : ''}.`,
            online: false,
          },
        ]
      : []),
  ].filter((m) => !m.online || f.onlinePayments !== false);

  return (
    <>
      <InfoHeader
        title="Payments"
        intro="Choose how you want to pay. Every payment option is shown at checkout for your order."
      />
      {f.onlinePayments === false && (
        <p className="mt-5 rounded-xl bg-warning-50 px-4 py-3 text-sm text-navy-800">
          Online payments are being set up right now.{' '}
          {f.codEnabled ? 'You can still pay with Cash on Delivery.' : ''}
        </p>
      )}
      <ul className="mt-6 grid gap-3 sm:grid-cols-2">
        {methods.map(({ icon: Icon, label, text }) => (
          <li key={label} className="flex gap-3 rounded-2xl border border-gray-100 p-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Icon className="size-5" aria-hidden />
            </span>
            <span>
              <span className="block font-semibold text-navy-900">{label}</span>
              <span className="text-sm text-gray-600">{text}</span>
            </span>
          </li>
        ))}
      </ul>
      <Section title="Secure payments">
        <p className="flex gap-2">
          <Lock className="mt-0.5 size-4 shrink-0 text-success-500" aria-hidden />
          <span>
            Online payments are processed by our PCI-DSS compliant payment partner over an encrypted
            connection. RSHUB never sees or stores your full card number, CVV or UPI PIN.
          </span>
        </p>
      </Section>
      {f.codEnabled && (
        <Section title="Cash on Delivery">
          <ul>
            <li>Available on eligible products and PIN codes; check on the product page.</li>
            {f.codMax && <li>Available for orders up to {f.codMax}.</li>}
            {f.codFee && <li>A COD fee of {f.codFee} applies.</li>}
            <li>Please keep the exact amount ready at delivery.</li>
          </ul>
        </Section>
      )}
      <Section title="Failed payments and refunds">
        <p>
          If money was deducted but the order was not confirmed, the amount is usually reversed
          automatically by your bank within 5–7 working days. Refunds for cancelled or returned
          orders go back to the original payment method.
        </p>
      </Section>
    </>
  );
}
