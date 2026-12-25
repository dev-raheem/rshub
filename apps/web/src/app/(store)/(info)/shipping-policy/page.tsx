import type { Metadata } from 'next';
import Link from 'next/link';
import { InfoHeader, LegalReviewNote, Section } from '@/components/store/info/prose';
import { policyFacts } from '@/components/store/info/settings-text';
import { ROUTES } from '@/components/store/lib/routes';
import { loadPublicSettings } from '@/components/store/lib/server-data';

export const metadata: Metadata = {
  title: 'Shipping Policy',
  description:
    'Delivery charges, timelines, serviceable PIN codes and tracking for orders on RSHUB.',
  alternates: { canonical: '/shipping-policy' },
};

export default async function ShippingPolicyPage() {
  const f = policyFacts(await loadPublicSettings());
  return (
    <>
      <InfoHeader
        eyebrow="Policy"
        title="Shipping Policy"
        intro="How and when your orders are delivered."
      />
      <Section title="Delivery charges">
        {f.freeShipping ? (
          <p>
            Delivery is <strong>free on {f.freeShipping}</strong>. For smaller orders, a delivery
            fee of <strong>{f.shippingFee}</strong> is added. The exact charge is always shown in
            your cart and at checkout before you pay.
          </p>
        ) : (
          <p>Any delivery charge is shown in your cart and at checkout before you pay.</p>
        )}
        {f.codEnabled && f.codFee && (
          <p>A Cash on Delivery fee of {f.codFee} applies to COD orders.</p>
        )}
      </Section>
      <Section title="Delivery timelines">
        <p>
          Estimated delivery dates are shown on each product page after you enter your PIN code, and
          again at checkout. Timelines depend on the seller&apos;s location, your PIN code and the
          courier partner. Orders are usually dispatched within 1–3 business days.
        </p>
        <p>
          Delays can happen because of weather, local restrictions, public holidays or courier
          issues. We will keep you informed through order updates.
        </p>
      </Section>
      <Section title="Serviceable locations">
        <p>
          We deliver to most PIN codes in India. Use the delivery check on a product page to confirm
          availability and Cash on Delivery for your address.
        </p>
      </Section>
      <Section title="Multiple sellers, multiple shipments">
        <p>
          An order with products from several sellers is split into separate shipments. Each
          shipment has its own tracking and may arrive on a different day.
        </p>
      </Section>
      <Section title="Tracking your order">
        <p>
          Track every shipment from <Link href={ROUTES.orders}>My Orders</Link>. Once shipped, you
          will see the courier name and the tracking number.
        </p>
      </Section>
      <Section title="Receiving your order">
        <ul>
          <li>Please check that the package is sealed and undamaged before accepting it.</li>
          <li>
            If the package is damaged or tampered with, you may refuse delivery or report it from
            the order page within 48 hours.
          </li>
          <li>
            For Cash on Delivery, keep the exact amount ready; delivery partners may not carry
            change.
          </li>
        </ul>
      </Section>
      <LegalReviewNote />
    </>
  );
}
