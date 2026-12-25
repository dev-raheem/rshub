import type { Metadata } from 'next';
import { BadgeCheck, RotateCcw, ShieldCheck, Truck } from 'lucide-react';
import Link from 'next/link';
import { Logo } from '@/components/brand/logo';

export const metadata: Metadata = {
  robots: { index: false, follow: true },
};

const VALUE_PROPS = [
  { Icon: ShieldCheck, title: 'Secure payments', body: 'UPI, cards, net banking and wallets via Razorpay, or Cash on Delivery.' },
  { Icon: Truck, title: 'Fast delivery across India', body: 'Track every package from the seller to your doorstep.' },
  { Icon: RotateCcw, title: 'Easy returns', body: 'Hassle-free returns and quick refunds on eligible items.' },
  { Icon: BadgeCheck, title: 'Verified sellers', body: 'Every seller is KYC-verified with GST invoices on every order.' },
];

/** Split-screen auth layout: RSHUB brand panel (desktop) + form panel. Single column on mobile. */
export default function AuthLayout({ children }: LayoutProps<'/'>) {
  return (
    <div className="relative flex min-h-screen flex-1 bg-white">
      <aside className="relative hidden w-[44%] max-w-[640px] shrink-0 overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-brand-900 text-white lg:flex lg:flex-col">
        <div aria-hidden className="pointer-events-none absolute -top-32 -right-24 size-[420px] rounded-full bg-brand-600/30 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -left-24 size-[380px] rounded-full bg-accent-500/20 blur-3xl" />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:22px_22px]"
        />
        <div className="relative flex flex-1 flex-col px-12 py-10 xl:px-16">
          {/* the logo itself is rendered once (in the header below) and positioned here on desktop:
              LogoMark uses a fixed SVG gradient id, so a second hidden copy would break the visible one */}
          <div className="h-12" aria-hidden />
          <div className="my-auto py-12">
            <p className="text-sm font-semibold tracking-wider text-accent-400 uppercase">India’s everything store</p>
            <h2 className="mt-3 font-display text-4xl leading-tight font-extrabold tracking-tight xl:text-[2.75rem]">
              Har Zaroorat,
              <br />
              <span className="text-accent-400">Ek Hi Hub!</span>
            </h2>
            <p className="mt-4 max-w-md text-base leading-relaxed text-gray-300">
              Mobiles, fashion, home, beauty, groceries and more from trusted sellers, at prices that make sense.
            </p>
            <ul className="mt-10 space-y-5">
              {VALUE_PROPS.map(({ Icon, title, body }) => (
                <li key={title} className="flex gap-4">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
                    <Icon className="size-5 text-accent-400" aria-hidden />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold">{title}</span>
                    <span className="mt-0.5 block text-sm text-gray-400">{body}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-xs text-gray-500">© RSHUB · All prices are inclusive of GST.</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between px-5 py-4 sm:px-8 lg:justify-end">
          <Link
            href="/"
            aria-label="RSHUB home"
            className="rounded-lg focus-visible:ring-4 focus-visible:ring-brand-100 focus-visible:outline-none lg:absolute lg:top-10 lg:left-12 lg:z-10 xl:left-16 lg:[&_.text-gray-500]:text-gray-300 lg:[&_.text-navy-900]:text-white"
          >
            <Logo showTagline />
          </Link>
          <Link href="/" className="text-sm font-semibold text-gray-600 hover:text-brand-700">
            Continue shopping
          </Link>
        </header>
        <main id="main" className="flex flex-1 items-start justify-center px-5 pt-4 pb-12 sm:items-center sm:px-8">
          <div className="w-full max-w-[440px]">{children}</div>
        </main>
        <footer className="px-5 pb-6 text-center text-xs text-gray-500 sm:px-8">
          <a href="/terms" className="hover:text-brand-700">
            Terms of Use
          </a>
          <span className="mx-2" aria-hidden>
            ·
          </span>
          <a href="/privacy" className="hover:text-brand-700">
            Privacy Policy
          </a>
          <span className="mx-2" aria-hidden>
            ·
          </span>
          <Link href="/support" className="hover:text-brand-700">
            Help
          </Link>
        </footer>
      </div>
    </div>
  );
}
