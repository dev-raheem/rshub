'use client';

import { AlertOctagon, ArrowRight, CheckCircle2, Circle, Clock, FileWarning, LifeBuoy, PartyPopper, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { cn, formatDateTime } from '@/lib/utils';
import { StatusBadge } from '../kit/status-badge';
import { DOC_STATUS_LABELS, SELLER_STATUS_LABELS } from '../lib/labels';
import type { SellerAccount } from '../lib/types';

/** Status screen for a seller account that is not (yet) able to sell. */
export function OnboardingStatus({ account }: { account: SellerAccount }) {
  const { status } = account;
  return (
    <div className="mx-auto max-w-3xl animate-fade-in space-y-6">
      {status === 'DRAFT' && (
        <Hero
          tone="brand"
          icon={<FileWarning />}
          title="Finish your seller registration"
          text="Your store is saved as a draft. Upload your KYC documents and submit your application for verification to start selling on RSHUB."
          action={
            <Button asChild variant="primary" size="lg">
              <Link href="/seller/onboarding">
                Continue registration <ArrowRight className="size-4" />
              </Link>
            </Button>
          }
        />
      )}
      {status === 'PENDING_REVIEW' && (
        <Hero
          tone="warning"
          icon={<Clock />}
          title="Your application is under review"
          text="Our seller verification team is checking your business details and documents. You’ll get a notification and an email as soon as a decision is made — there’s nothing else you need to do right now."
        />
      )}
      {status === 'REJECTED' && (
        <Hero
          tone="danger"
          icon={<AlertOctagon />}
          title="A few changes are needed"
          text="We couldn’t approve your application yet. Review the note from our team, fix the details or documents, and resubmit."
          note={account.rejectionReason}
          action={
            <Button asChild variant="primary" size="lg">
              <Link href="/seller/onboarding">
                Fix and resubmit <ArrowRight className="size-4" />
              </Link>
            </Button>
          }
        />
      )}
      {status === 'SUSPENDED' && (
        <Hero
          tone="danger"
          icon={<AlertOctagon />}
          title="Your seller account is suspended"
          text="Your listings are hidden from the storefront and new orders are paused. Please contact seller support to resolve this."
          note={account.rejectionReason}
          action={
            <Button asChild variant="secondary" size="lg">
              <Link href="/seller/help#contact">
                <LifeBuoy className="size-4" /> Contact seller support
              </Link>
            </Button>
          }
        />
      )}
      {status === 'APPROVED' && (
        <Hero
          tone="success"
          icon={<PartyPopper />}
          title="You’re approved — welcome to RSHUB!"
          text="Your store is live. Add products, manage orders and track your payouts from the seller dashboard."
          action={
            <Button asChild variant="primary" size="lg">
              <Link href="/seller">
                Go to dashboard <ArrowRight className="size-4" />
              </Link>
            </Button>
          }
        />
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-gray-200/80 bg-white p-5 shadow-card">
          <h2 className="text-base font-bold text-navy-900">Application progress</h2>
          <Timeline account={account} />
        </section>
        <section className="rounded-2xl border border-gray-200/80 bg-white p-5 shadow-card">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-navy-900">Checklist</h2>
            <StatusBadge status={status} label={SELLER_STATUS_LABELS[status]} />
          </div>
          <ul className="mt-4 space-y-3">
            {account.checklist.items.map((item) => (
              <li key={item.key} className="flex items-start gap-3">
                {item.done ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success-500" aria-hidden /> : <Circle className="mt-0.5 size-5 shrink-0 text-gray-300" aria-hidden />}
                <div className="min-w-0 flex-1">
                  <p className={cn('text-sm', item.done ? 'font-medium text-navy-900' : 'text-gray-600')}>{item.label}</p>
                  {item.documentStatus && (
                    <p className={cn('text-xs', item.documentStatus === 'REJECTED' ? 'font-semibold text-danger-500' : 'text-gray-500')}>{DOC_STATUS_LABELS[item.documentStatus]}</p>
                  )}
                </div>
                <span className="sr-only">{item.done ? 'done' : 'pending'}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

const heroTones = {
  brand: 'from-brand-600 to-brand-800',
  warning: 'from-amber-500 to-accent-600',
  danger: 'from-danger-500 to-rose-700',
  success: 'from-success-500 to-emerald-700',
} as const;

function Hero({ tone, icon, title, text, note, action }: { tone: keyof typeof heroTones; icon: React.ReactNode; title: string; text: string; note?: string | null; action?: React.ReactNode }) {
  return (
    <section className={cn('relative overflow-hidden rounded-3xl bg-gradient-to-br p-6 text-white shadow-pop sm:p-8', heroTones[tone])}>
      <div className="absolute -top-16 -right-16 size-56 rounded-full bg-white/10" aria-hidden />
      <div className="relative">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-white/15 [&_svg]:size-6">{icon}</span>
        <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
        <p className="mt-2 max-w-xl text-sm text-white/85 sm:text-base">{text}</p>
        {note && (
          <div className="mt-4 rounded-2xl bg-white/95 p-4 text-sm text-navy-900">
            <p className="text-xs font-bold tracking-wider text-gray-500 uppercase">Note from RSHUB</p>
            <p className="mt-1 whitespace-pre-line">{note}</p>
          </div>
        )}
        {action && <div className="mt-6 [&_a]:bg-white [&_a]:text-navy-900 [&_a:hover]:bg-gray-100">{action}</div>}
      </div>
    </section>
  );
}

function Timeline({ account }: { account: SellerAccount }) {
  const submitted = account.status === 'PENDING_REVIEW' || account.status === 'APPROVED' || account.status === 'SUSPENDED';
  const steps = [
    { label: 'Store registered', done: true, at: account.createdAt },
    { label: account.status === 'REJECTED' ? 'Changes requested' : 'Application submitted', done: submitted, current: account.status === 'DRAFT' || account.status === 'REJECTED' },
    { label: 'Verification by RSHUB', done: account.status === 'APPROVED' || account.status === 'SUSPENDED', current: account.status === 'PENDING_REVIEW' },
    { label: 'Store live', done: account.status === 'APPROVED', at: account.approvedAt },
  ];
  return (
    <ol className="mt-4 space-y-0">
      {steps.map((s, i) => (
        <li key={s.label} className="relative flex gap-3 pb-5 last:pb-0">
          {i < steps.length - 1 && <span className={cn('absolute top-6 left-[11px] h-full w-0.5', s.done ? 'bg-success-500' : 'bg-gray-200')} aria-hidden />}
          <span
            className={cn(
              'relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full',
              s.done ? 'bg-success-500 text-white' : s.current ? 'bg-accent-500 text-white ring-4 ring-accent-100' : 'bg-gray-200 text-gray-400',
            )}
          >
            {s.done ? <ShieldCheck className="size-3.5" aria-hidden /> : <span className="size-2 rounded-full bg-current" />}
          </span>
          <div>
            <p className={cn('text-sm font-semibold', s.done || s.current ? 'text-navy-900' : 'text-gray-500')}>{s.label}</p>
            {s.at && s.done && <p className="text-xs text-gray-500">{formatDateTime(s.at)}</p>}
            {s.current && !s.done && <p className="text-xs font-medium text-accent-600">In progress</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
