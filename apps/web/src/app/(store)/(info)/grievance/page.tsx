import type { Metadata } from 'next';
import Link from 'next/link';
import { DetailList, InfoHeader, LegalReviewNote, Section } from '@/components/store/info/prose';
import { configured } from '@/components/store/info/settings-text';
import { ROUTES } from '@/components/store/lib/routes';
import { loadPublicSettings } from '@/components/store/lib/server-data';

export const metadata: Metadata = {
  title: 'Grievance Redressal',
  description:
    'Contact details of the RSHUB Grievance Officer and the grievance redressal process under the Consumer Protection (E-Commerce) Rules, 2020.',
  alternates: { canonical: '/grievance' },
};

export default async function GrievancePage() {
  const s = await loadPublicSettings();
  const o = s?.grievanceOfficer;
  const name = configured(o?.name);
  const email = configured(o?.email);
  const phone = configured(o?.phone);
  const address = configured(o?.address);
  const entity = configured(s?.legalEntity.name);
  const entityAddress = configured(s?.legalEntity.address);
  const gstin = configured(s?.legalEntity.gstin);
  const cin = configured(s?.legalEntity.cin);

  const officer = [
    ...(name ? [{ label: 'Name', value: name }] : []),
    { label: 'Designation', value: 'Grievance Officer' },
    ...(email
      ? [
          {
            label: 'Email',
            value: (
              <a href={`mailto:${email}`} className="text-brand-700 hover:underline">
                {email}
              </a>
            ),
          },
        ]
      : []),
    ...(phone
      ? [
          {
            label: 'Phone',
            value: (
              <a
                href={`tel:${phone.replace(/\s+/g, '')}`}
                className="text-brand-700 hover:underline"
              >
                {phone}
              </a>
            ),
          },
        ]
      : []),
    ...(address ? [{ label: 'Address', value: address }] : []),
  ];
  const company = [
    ...(entity ? [{ label: 'Legal entity', value: entity }] : []),
    ...(entityAddress ? [{ label: 'Registered address', value: entityAddress }] : []),
    ...(gstin ? [{ label: 'GSTIN', value: gstin }] : []),
    ...(cin ? [{ label: 'CIN', value: cin }] : []),
  ];

  return (
    <>
      <InfoHeader
        eyebrow="Policy"
        title="Grievance Redressal"
        intro="In accordance with the Consumer Protection (E-Commerce) Rules, 2020 and the Information Technology Act, 2000, the details of our Grievance Officer are given below."
      />
      <Section title="Grievance Officer">
        {s ? (
          <DetailList items={officer} />
        ) : (
          <p>
            Grievance Officer details could not be loaded right now. Please refresh the page or try
            again later.
          </p>
        )}
      </Section>
      {company.length > 0 && (
        <Section title="Company details">
          <DetailList items={company} />
        </Section>
      )}
      <Section title="How to raise a grievance">
        <ol>
          <li>
            For order issues, first try the options on the order in{' '}
            <Link href={ROUTES.orders}>My Orders</Link> or see{' '}
            <Link href="/contact">Contact us</Link>.
          </li>
          <li>
            If unresolved, write to the Grievance Officer with your name, registered email or phone,
            order number (if any) and a description of the issue.
          </li>
          <li>
            We acknowledge every complaint within 48 hours and aim to resolve it within one month of
            receipt.
          </li>
        </ol>
      </Section>
      <Section title="Further escalation">
        <p>
          If you are not satisfied with our resolution, you may approach the National Consumer
          Helpline (dial 1915 or visit consumerhelpline.gov.in) or the appropriate consumer
          commission. For personal data complaints, you may approach the Data Protection Board of
          India after exhausting our grievance process.
        </p>
      </Section>
      <LegalReviewNote />
    </>
  );
}
