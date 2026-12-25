import type { Metadata } from 'next';
import Link from 'next/link';
import { InfoHeader, LegalReviewNote, Section } from '@/components/store/info/prose';
import { ROUTES } from '@/components/store/lib/routes';

export const metadata: Metadata = {
  title: 'Cancellation Policy',
  description:
    'When and how you can cancel an order on RSHUB, and how refunds for cancelled orders work.',
  alternates: { canonical: '/cancellation-policy' },
};

export default function CancellationPolicyPage() {
  return (
    <>
      <InfoHeader
        eyebrow="Policy"
        title="Cancellation Policy"
        intro="Changed your mind? You can cancel most orders before they are shipped."
      />
      <Section title="Cancelling an order">
        <ul>
          <li>
            You can cancel an order, or individual items in it, from{' '}
            <Link href={ROUTES.orders}>My Orders</Link> until the seller ships it.
          </li>
          <li>
            Once an item has shipped, it cannot be cancelled. You can refuse the delivery or request
            a return after delivery, where the product is returnable.
          </li>
          <li>
            Orders that are awaiting payment are cancelled automatically if payment is not completed
            in time.
          </li>
        </ul>
      </Section>
      <Section title="Cancellations by the seller or RSHUB">
        <p>
          An order may be cancelled by the seller or by us if the product is out of stock, the
          address is not serviceable, the price was listed incorrectly, or the order appears
          fraudulent. You will be notified and any amount paid will be refunded in full.
        </p>
      </Section>
      <Section title="Refunds for cancelled orders">
        <p>
          For prepaid orders, the refund is initiated to your original payment method as soon as the
          cancellation is confirmed. Banks usually credit it within 5–7 working days. Nothing is
          charged for cancelled Cash on Delivery orders.
        </p>
      </Section>
      <LegalReviewNote />
    </>
  );
}
