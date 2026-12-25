import { BadgeCheck, BarChart3, FileCheck2, IndianRupee, PackageCheck, ShieldCheck, Sparkles, Store, Truck, Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { siteUrl } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Sell on RSHUB — grow your business across India',
  description:
    'Register as a seller on RSHUB: list your products, reach customers across India, ship with your courier or ours, get GST invoices generated automatically and receive transparent settlements.',
  alternates: { canonical: siteUrl('/sell') },
};

const BENEFITS = [
  { Icon: Users, title: 'Customers across India', body: 'Your products appear in RSHUB search, category pages, deals and personalised recommendations on web and the RSHUB Shopping app.' },
  { Icon: IndianRupee, title: 'Transparent settlements', body: 'See the commission, fees, GST, TCS and TDS on every single order line before it is paid out. No hidden charges.' },
  { Icon: FileCheck2, title: 'GST invoices, automatically', body: 'A GST tax invoice in your name is generated when you pack an order — with HSN, CGST/SGST or IGST worked out for you.' },
  { Icon: Truck, title: 'Ship your way', body: 'Use your own courier and enter the AWB, or ship through our integrated courier partner for automatic pickup and tracking.' },
  { Icon: Sparkles, title: 'AI listing assistant', body: 'Write better product titles, descriptions, highlights and SEO text in seconds — you review everything before it goes live.' },
  { Icon: BarChart3, title: 'Real-time seller dashboard', body: 'Track orders, revenue, top products, returns and payouts in one place, with CSV exports for your accountant.' },
];

const STEPS = [
  { Icon: Store, title: 'Register your business', body: 'Store name, business details, pickup address and bank account. Takes about 10 minutes.' },
  { Icon: ShieldCheck, title: 'Complete KYC', body: 'Upload your PAN, a cancelled cheque and your GST certificate (if registered). Your data is encrypted.' },
  { Icon: BadgeCheck, title: 'Get approved', body: 'Our seller team verifies your documents, usually within 1–2 working days.' },
  { Icon: PackageCheck, title: 'List & start selling', body: 'Add products, accept orders, pack and ship — and get paid to your bank account.' },
];

const FAQ = [
  { q: 'Who can sell on RSHUB?', a: 'Individuals, proprietorships, partnerships, LLPs and companies in India with a PAN and a bank account. GST registration is required for most categories — check with your tax adviser.' },
  { q: 'How much commission does RSHUB charge?', a: 'Commission is a percentage of the selling price that depends on the product category (for example, lower for mobiles and higher for fashion), plus 18% GST on the commission. Your exact rates are shown in your seller dashboard before you sell, and every order line shows the deduction.' },
  { q: 'When do I get paid?', a: 'Each delivered item becomes payable once its return window closes. Eligible items are settled to your registered bank account in regular payout cycles, with the bank UTR shown for every payout.' },
  { q: 'Do I need my own courier?', a: 'No. You can use your own courier and enter the tracking details, or use RSHUB’s integrated courier partner where available.' },
];

export default function SellOnRshubPage() {
  return (
    <main id="main">
      <section className="relative overflow-hidden bg-gradient-to-br from-navy-900 via-navy-800 to-brand-800 text-white">
        <div className="absolute -top-24 -right-24 size-96 rounded-full bg-accent-500/20 blur-3xl" aria-hidden />
        <div className="container-page relative grid gap-10 py-16 md:py-24 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm font-semibold text-accent-300">
              <Store className="size-4" aria-hidden /> RSHUB Seller
            </p>
            <h1 className="text-4xl font-extrabold leading-tight text-balance md:text-5xl">Sell to customers across India with RSHUB</h1>
            <p className="mt-5 max-w-xl text-lg text-gray-300">
              List your products, manage orders and shipping, and get paid on time — with GST invoices and transparent settlements built in.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button size="lg" asChild>
                <Link href="/seller/onboarding">Start selling</Link>
              </Button>
              <Button size="lg" variant="outline" className="border-white/30 bg-transparent text-white hover:border-white hover:text-white" asChild>
                <Link href="/seller">Seller login</Link>
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {[
              ['10 min', 'to register'],
              ['24 h', 'listing review'],
              ['0', 'joining fee'],
              ['100%', 'digital KYC'],
            ].map(([n, l]) => (
              <div key={l} className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur">
                <div className="text-3xl font-extrabold text-white">{n}</div>
                <div className="mt-1 text-sm text-gray-300">{l}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container-page py-16">
        <h2 className="text-center text-3xl font-extrabold text-navy-900">Why sell on RSHUB</h2>
        <p className="mx-auto mt-2 max-w-2xl text-center text-gray-500">Everything you need to run your online business, in one hub.</p>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {BENEFITS.map(({ Icon, title, body }) => (
            <div key={title} className="rounded-2xl border border-gray-100 bg-white p-6 shadow-card transition-shadow hover:shadow-card-hover">
              <div className="flex size-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                <Icon className="size-6" aria-hidden />
              </div>
              <h3 className="mt-4 text-lg font-bold text-navy-900">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-gray-600">{body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-gray-50 py-16">
        <div className="container-page">
          <h2 className="text-center text-3xl font-extrabold text-navy-900">How it works</h2>
          <ol className="mt-10 grid gap-5 md:grid-cols-4">
            {STEPS.map(({ Icon, title, body }, i) => (
              <li key={title} className="relative rounded-2xl bg-white p-6 shadow-card">
                <span className="absolute top-5 right-5 text-4xl font-extrabold text-gray-100" aria-hidden>
                  {i + 1}
                </span>
                <Icon className="size-7 text-accent-500" aria-hidden />
                <h3 className="mt-4 font-bold text-navy-900">{title}</h3>
                <p className="mt-1.5 text-sm text-gray-600">{body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-10 text-center">
            <Button size="lg" asChild>
              <Link href="/seller/onboarding">Register as a seller</Link>
            </Button>
          </div>
        </div>
      </section>

      <section className="container-page py-16">
        <h2 className="text-center text-3xl font-extrabold text-navy-900">Frequently asked questions</h2>
        <div className="mx-auto mt-8 max-w-3xl space-y-3">
          {FAQ.map((f) => (
            <details key={f.q} className="group rounded-2xl border border-gray-200 bg-white p-5 open:shadow-card">
              <summary className="cursor-pointer list-none font-semibold text-navy-900">
                <span className="flex items-center justify-between gap-3">
                  {f.q}
                  <span className="text-xl text-brand-600 transition-transform group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-gray-600">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </main>
  );
}
