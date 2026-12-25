import type { Metadata } from 'next';
import Link from 'next/link';
import { InfoHeader, LegalReviewNote, Section } from '@/components/store/info/prose';
import { configured } from '@/components/store/info/settings-text';
import { loadPublicSettings } from '@/components/store/lib/server-data';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'What personal data RSHUB collects, why, how it is protected, and your rights under the Digital Personal Data Protection Act, 2023.',
  alternates: { canonical: '/privacy' },
};

export default async function PrivacyPage() {
  const s = await loadPublicSettings();
  const entity = configured(s?.legalEntity.name) ?? 'the operator of RSHUB';
  const officerEmail = configured(s?.grievanceOfficer.email);
  return (
    <>
      <InfoHeader
        eyebrow="Policy"
        title="Privacy Policy"
        intro={`${entity} is the Data Fiduciary for personal data processed on RSHUB. This policy explains what we collect, why, and the rights you have under the Digital Personal Data Protection Act, 2023 (DPDP Act).`}
      />
      <LegalReviewNote />
      <Section title="1. Data we collect">
        <ul>
          <li>
            <strong>Account data:</strong> name, email address, mobile number and password (stored
            only as a secure hash).
          </li>
          <li>
            <strong>Order data:</strong> delivery addresses, items purchased, payment status,
            invoices, returns and refunds.
          </li>
          <li>
            <strong>Payment data:</strong> processed by our payment partner. We receive a payment
            reference and status, never your full card number, CVV or UPI PIN.
          </li>
          <li>
            <strong>Usage data:</strong> products viewed, searches, wishlist and cart contents,
            device and browser information, and approximate location from your PIN code.
          </li>
          <li>
            <strong>Communications:</strong> support requests, reviews and messages you send us.
          </li>
          <li>
            <strong>Sellers:</strong> business and KYC details (PAN, GSTIN, bank account), stored
            encrypted.
          </li>
        </ul>
      </Section>
      <Section title="2. Why we use it">
        <ul>
          <li>
            To create and secure your account, process orders, payments, deliveries, returns and
            refunds (performance of the service you request).
          </li>
          <li>To send order updates and respond to support requests.</li>
          <li>
            To show personalised recommendations and recently viewed products, which you can turn
            off in your account settings.
          </li>
          <li>
            To send marketing emails or notifications only with your consent; you can unsubscribe at
            any time.
          </li>
          <li>
            To prevent fraud and abuse, and to comply with legal obligations such as tax and
            consumer protection laws.
          </li>
        </ul>
      </Section>
      <Section title="3. Sharing">
        <p>We share only what is needed with:</p>
        <ul>
          <li>sellers, to fulfil your order (name, delivery address and phone number);</li>
          <li>
            courier, payment, cloud hosting, email and SMS service providers acting on our
            instructions;
          </li>
          <li>government authorities, when required by law.</li>
        </ul>
        <p>We do not sell your personal data.</p>
      </Section>
      <Section title="4. Retention and security">
        <p>
          We keep personal data only as long as needed for the purposes above. Order and invoice
          records are retained for the period required by tax laws even after an account is deleted.
          Data is protected with encryption in transit, encryption of sensitive fields, access
          controls and audit logs.
        </p>
      </Section>
      <Section title="5. Your rights under the DPDP Act, 2023">
        <ul>
          <li>
            <strong>Access:</strong> obtain a summary of the personal data we process about you.
          </li>
          <li>
            <strong>Correction and completion:</strong> update inaccurate or incomplete data, most
            of which you can do from your account.
          </li>
          <li>
            <strong>Erasure:</strong> request deletion of your account and personal data, subject to
            legal retention requirements.
          </li>
          <li>
            <strong>Withdraw consent:</strong> for marketing and personalisation, at any time,
            without affecting processing done before.
          </li>
          <li>
            <strong>Nominate:</strong> a person to exercise your rights in the event of death or
            incapacity.
          </li>
          <li>
            <strong>Grievance redressal:</strong> raise a complaint with our Grievance Officer, and,
            if unresolved, with the Data Protection Board of India.
          </li>
        </ul>
        <p>
          You can request a data export or account deletion from your account settings
          {officerEmail ? (
            <>
              , or by writing to <a href={`mailto:${officerEmail}`}>{officerEmail}</a>
            </>
          ) : null}
          .
        </p>
      </Section>
      <Section title="6. Cookies">
        <p>
          We use essential cookies to keep you signed in and secure your session, and local storage
          to remember your cart, recent searches and PIN code on your device.
        </p>
      </Section>
      <Section title="7. Children">
        <p>
          RSHUB is not directed at children. We do not knowingly process the personal data of
          children without verifiable parental consent.
        </p>
      </Section>
      <Section title="8. Contact">
        <p>
          For privacy questions or to exercise your rights, contact our{' '}
          <Link href="/grievance">Grievance Officer</Link>.
        </p>
      </Section>
    </>
  );
}
