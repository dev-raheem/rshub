import type { Metadata } from 'next';
import Link from 'next/link';
import { InfoHeader, LegalReviewNote, Section } from '@/components/store/info/prose';
import { configured } from '@/components/store/info/settings-text';
import { loadPublicSettings } from '@/components/store/lib/server-data';

export const metadata: Metadata = {
  title: 'Terms of Use',
  description: 'The terms that govern your use of the RSHUB marketplace website and apps.',
  alternates: { canonical: '/terms' },
};

export default async function TermsPage() {
  const s = await loadPublicSettings();
  const entity = configured(s?.legalEntity.name) ?? 'the operator of RSHUB';
  return (
    <>
      <InfoHeader
        eyebrow="Policy"
        title="Terms of Use"
        intro={`These terms are an agreement between you and ${entity} ("RSHUB", "we", "us") for using the RSHUB website and apps.`}
      />
      <LegalReviewNote />
      <Section title="1. The marketplace">
        <p>
          RSHUB is an online marketplace. Products are listed and sold by independent third-party
          sellers. Unless stated otherwise, the contract of sale is between you and the seller, and
          RSHUB acts as an intermediary under the Information Technology Act, 2000 and the Consumer
          Protection (E-Commerce) Rules, 2020.
        </p>
      </Section>
      <Section title="2. Your account">
        <ul>
          <li>
            You must be at least 18 years old, or use RSHUB under the supervision of a parent or
            guardian.
          </li>
          <li>
            Keep your login details confidential. You are responsible for activity on your account.
          </li>
          <li>
            Provide accurate information, including your name, contact details and delivery address.
          </li>
        </ul>
      </Section>
      <Section title="3. Prices, offers and orders">
        <ul>
          <li>
            All prices are in Indian Rupees and inclusive of applicable taxes unless stated
            otherwise. Delivery and other charges are shown before you pay.
          </li>
          <li>
            Placing an order is an offer to buy. An order is accepted when the seller confirms it.
            Orders may be cancelled for stock, pricing errors or suspected fraud, with a full
            refund.
          </li>
          <li>Coupons and offers are subject to their own terms, shown at checkout.</li>
        </ul>
      </Section>
      <Section title="4. Cancellations, returns and refunds">
        <p>
          See our <Link href="/cancellation-policy">Cancellation Policy</Link> and{' '}
          <Link href="/returns-policy">Returns &amp; Refunds Policy</Link>.
        </p>
      </Section>
      <Section title="5. Acceptable use">
        <p>You agree not to misuse RSHUB, including by:</p>
        <ul>
          <li>
            posting false, misleading, unlawful, or infringing content, including fake reviews;
          </li>
          <li>
            attempting to access other accounts, interfere with security, or scrape the service
            without permission;
          </li>
          <li>
            reselling products purchased on RSHUB in violation of seller or brand terms, or abusing
            offers and returns.
          </li>
        </ul>
      </Section>
      <Section title="6. Reviews and content">
        <p>
          Reviews must reflect your genuine experience. By posting content you grant RSHUB a
          non-exclusive licence to display it on the service. We may remove content that breaks
          these terms or the law.
        </p>
      </Section>
      <Section title="7. Intellectual property">
        <p>
          The RSHUB name, logo and site design belong to us. Product names, images and brands belong
          to their respective owners.
        </p>
      </Section>
      <Section title="8. Liability">
        <p>
          To the extent permitted by law, RSHUB is not liable for indirect or consequential losses.
          Nothing in these terms limits your rights as a consumer under the Consumer Protection Act,
          2019.
        </p>
      </Section>
      <Section title="9. Governing law and grievances">
        <p>
          These terms are governed by the laws of India. For complaints, contact our{' '}
          <Link href="/grievance">Grievance Officer</Link>.
        </p>
      </Section>
      <Section title="10. Changes">
        <p>
          We may update these terms. The updated version applies from the date it is published on
          this page.
        </p>
      </Section>
    </>
  );
}
