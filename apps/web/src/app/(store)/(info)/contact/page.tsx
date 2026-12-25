import { HelpCircle, Mail, MapPin, Package, Phone, Scale, Store } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DetailList, InfoHeader, Section } from '@/components/store/info/prose';
import { configured } from '@/components/store/info/settings-text';
import { ROUTES } from '@/components/store/lib/routes';
import { loadPublicSettings } from '@/components/store/lib/server-data';

export const metadata: Metadata = {
  title: 'Contact us',
  description:
    'Get help with orders, returns, payments and your RSHUB account. Find our support channels and grievance officer details.',
  alternates: { canonical: '/contact' },
};

function Channel({
  icon,
  title,
  children,
  href,
  cta,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
  href: string;
  cta: string;
}) {
  return (
    <li className="flex flex-col rounded-2xl border border-gray-100 bg-white p-5 shadow-card">
      <span className="flex size-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600 [&_svg]:size-5">
        {icon}
      </span>
      <p className="mt-3 font-semibold text-navy-900">{title}</p>
      <p className="mt-1 flex-1 text-sm text-gray-600">{children}</p>
      <Link href={href} className="mt-4 text-sm font-semibold text-brand-700 hover:underline">
        {cta} →
      </Link>
    </li>
  );
}

export default async function ContactPage() {
  const s = await loadPublicSettings();
  const officer = s?.grievanceOfficer;
  const email = configured(officer?.email);
  const phone = configured(officer?.phone);
  const entityName = configured(s?.legalEntity.name);
  const entityAddress = configured(s?.legalEntity.address);

  return (
    <>
      <InfoHeader
        title="Contact us"
        intro="We are here to help. The fastest way to get help with an order is from the order itself, where we already have all the details."
      />
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Channel
          icon={<Package />}
          title="Help with an order"
          href={ROUTES.orders}
          cta="Go to my orders"
        >
          Track, cancel or return an order, download invoices or ask about a delivery from your
          orders page.
        </Channel>
        <Channel icon={<HelpCircle />} title="Help centre" href="/help" cta="Read FAQs">
          Answers to common questions on payments, delivery, returns, refunds and your account.
        </Channel>
        <Channel icon={<Store />} title="Selling on RSHUB" href={ROUTES.sell} cta="Start selling">
          Register your business, list products and manage orders from the seller dashboard.
        </Channel>
      </ul>

      <Section title="Write to us">
        <div className="grid gap-3 sm:grid-cols-2">
          {email && (
            <a
              href={`mailto:${email}`}
              className="flex items-center gap-3 rounded-xl border border-gray-100 p-4 !text-navy-900 hover:border-brand-200 hover:!no-underline"
            >
              <Mail className="size-5 text-brand-600" aria-hidden />
              <span>
                <span className="block text-xs font-semibold text-gray-500">Email</span>
                {email}
              </span>
            </a>
          )}
          {phone && (
            <a
              href={`tel:${phone.replace(/\s+/g, '')}`}
              className="flex items-center gap-3 rounded-xl border border-gray-100 p-4 !text-navy-900 hover:border-brand-200 hover:!no-underline"
            >
              <Phone className="size-5 text-brand-600" aria-hidden />
              <span>
                <span className="block text-xs font-semibold text-gray-500">Phone</span>
                {phone}
              </span>
            </a>
          )}
        </div>
        {!email && !phone && (
          <p>
            Our support contact details are being set up. Please use your orders page or the help
            centre in the meantime.
          </p>
        )}
        <p>
          Please include your order number so that we can help you faster. Never share your
          password, OTP, full card number or UPI PIN with anyone, including people claiming to be
          from RSHUB.
        </p>
      </Section>

      <Section title="Grievance redressal">
        <p className="flex items-start gap-2">
          <Scale className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
          <span>
            If you are not satisfied with the resolution of your issue, you can contact our
            Grievance Officer. See <Link href="/grievance">Grievance Redressal</Link> for details
            and timelines.
          </span>
        </p>
      </Section>

      {(entityName || entityAddress) && (
        <Section title="Registered office">
          <DetailList
            items={[
              ...(entityName ? [{ label: 'Legal entity', value: entityName }] : []),
              ...(entityAddress
                ? [
                    {
                      label: 'Address',
                      value: (
                        <span className="flex gap-1.5">
                          <MapPin className="mt-0.5 size-4 shrink-0 text-gray-400" aria-hidden />
                          {entityAddress}
                        </span>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </Section>
      )}
    </>
  );
}
