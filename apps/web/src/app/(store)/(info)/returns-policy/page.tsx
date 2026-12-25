import type { Metadata } from 'next';
import Link from 'next/link';
import { InfoHeader, LegalReviewNote, Section } from '@/components/store/info/prose';
import { policyFacts } from '@/components/store/info/settings-text';
import { ROUTES } from '@/components/store/lib/routes';
import { loadPublicSettings } from '@/components/store/lib/server-data';

export const metadata: Metadata = {
  title: 'Returns & Refunds Policy',
  description: 'Return windows, eligible products, pickups and refund timelines on RSHUB.',
  alternates: { canonical: '/returns-policy' },
};

export default async function ReturnsPolicyPage() {
  const f = policyFacts(await loadPublicSettings());
  return (
    <>
      <InfoHeader
        eyebrow="Policy"
        title="Returns & Refunds Policy"
        intro="If something is not right with your order, we will help you return it and get your money back."
      />
      <Section title="Return window">
        <p>
          {f.returnWindow ? (
            <>
              Most products can be returned within <strong>{f.returnWindow} of delivery</strong>
              .{' '}
            </>
          ) : null}
          The return window for each product is shown on its product page and may be shorter or
          longer depending on the category and the seller. Products marked &quot;Not
          returnable&quot; cannot be returned unless they arrive damaged, defective or different
          from what you ordered.
        </p>
      </Section>
      <Section title="Eligible reasons">
        <ul>
          <li>Damaged, defective or missing parts on arrival</li>
          <li>Wrong product, size or colour delivered</li>
          <li>Product significantly different from its description or images</li>
          <li>Size or fit issues on fashion items marked returnable</li>
        </ul>
      </Section>
      <Section title="Conditions">
        <ul>
          <li>
            Items must be unused, with original tags, packaging, accessories, manuals and free
            gifts.
          </li>
          <li>For electronics, the serial or IMEI number must match the one we shipped.</li>
          <li>
            Innerwear, personal care, perishables and customised products are generally not
            returnable for hygiene and safety reasons.
          </li>
        </ul>
      </Section>
      <Section title="How to return">
        <ol>
          <li>
            Open the delivered order in <Link href={ROUTES.orders}>My Orders</Link> and choose
            Return.
          </li>
          <li>Select the item and the reason, and add photos if the product is damaged.</li>
          <li>
            Once approved, hand the item to the pickup partner or follow the instructions shown on
            the order.
          </li>
        </ol>
      </Section>
      <Section title="Refunds">
        <p>
          After the returned item passes a quality check, we initiate the refund to your original
          payment method. Banks usually credit refunds within 5–7 working days. For Cash on Delivery
          orders, refunds are made to the bank account or UPI ID you provide.
        </p>
        <p>You can follow the refund status on the order page.</p>
      </Section>
      <LegalReviewNote />
    </>
  );
}
