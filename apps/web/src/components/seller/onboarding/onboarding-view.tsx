'use client';

import type { SessionUser } from '@rshub/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { Logo } from '@/components/brand/logo';
import { qk } from '@/lib/query-keys';
import { cn } from '@/lib/utils';
import { sk } from '../lib/keys';
import { WIZARD_STEPS, canEditOnboarding, initialStep, type WizardStep } from '../lib/onboarding';
import type { SellerAccount } from '../lib/types';
import { SellerGate } from '../shell/seller-gate';
import { OnboardingStatus } from './onboarding-status';
import { AddressStep, BankStep, BusinessStep, emptyRegistration, type RegistrationDraft } from './steps-details';
import { DocumentsStep } from './step-documents';
import { ReviewStep } from './step-review';

export function OnboardingPage() {
  return (
    <SellerGate mode="onboarding">
      {({ user, account }) => (account && !canEditOnboarding(account.status) ? <OnboardingStatus account={account} /> : <Wizard user={user} initialAccount={account} />)}
    </SellerGate>
  );
}

function Wizard({ user, initialAccount }: { user: SessionUser; initialAccount: SellerAccount | null }) {
  const qc = useQueryClient();
  const [account, setAccount] = useState<SellerAccount | null>(initialAccount);
  const [step, setStep] = useState<WizardStep>(() => initialStep(initialAccount));
  const [draft, setDraft] = useState<RegistrationDraft>(() => emptyRegistration(user));
  const idx = WIZARD_STEPS.findIndex((s) => s.key === step);

  const onAccount = (a: SellerAccount) => {
    setAccount(a);
    qc.setQueryData(sk.me, a);
    qc.setQueryData<SessionUser | null>(qk.session, (u) => (u ? { ...u, seller: { id: a.id, storeName: a.storeName, slug: a.slug, status: a.status } } : u));
    void qc.invalidateQueries({ queryKey: qk.session });
  };

  const go = (s: WizardStep) => {
    setStep(s);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  // Steps after "bank" need a registered account.
  const reachable = (i: number) => i <= idx || account != null;

  return (
    <div className="animate-fade-in">
      <div className="mb-6 overflow-hidden rounded-3xl bg-gradient-to-br from-navy-900 via-navy-800 to-brand-800 p-6 text-white sm:p-8">
        <Logo theme="dark" surface="Seller" />
        <h1 className="mt-5 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{account ? 'Complete your seller application' : 'Start selling on RSHUB'}</h1>
        <p className="mt-2 max-w-2xl text-sm text-white/80">
          {account?.status === 'REJECTED'
            ? 'Update the details or documents our team flagged, then resubmit your application.'
            : 'Tell us about your business, where we should pick up orders and where to send your payouts. It takes about 10 minutes — keep your PAN, bank details and GST certificate (if registered) handy.'}
        </p>
      </div>

      <nav aria-label="Registration steps" className="mb-6">
        <ol className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          {WIZARD_STEPS.map((s, i) => {
            const done = i < idx || (account != null && i < 3);
            const active = s.key === step;
            const can = reachable(i);
            return (
              <li key={s.key} className="shrink-0">
                <button
                  type="button"
                  disabled={!can}
                  onClick={() => go(s.key)}
                  aria-current={active ? 'step' : undefined}
                  className={cn(
                    'flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed',
                    active ? 'border-brand-600 bg-brand-600 text-white' : done ? 'border-success-500/30 bg-success-50 text-success-500' : 'border-gray-200 bg-white text-gray-500',
                  )}
                >
                  <span className={cn('flex size-5 items-center justify-center rounded-full text-xs', active ? 'bg-white/20' : done ? 'bg-success-500 text-white' : 'bg-gray-100')}>
                    {done && !active ? <Check className="size-3" aria-hidden /> : i + 1}
                  </span>
                  {s.label}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {step === 'business' && <BusinessStep draft={draft} setDraft={setDraft} account={account} onAccount={onAccount} onNext={() => go('address')} />}
      {step === 'address' && <AddressStep draft={draft} setDraft={setDraft} account={account} onBack={() => go('business')} onNext={() => go('bank')} />}
      {step === 'bank' && <BankStep draft={draft} setDraft={setDraft} account={account} onAccount={onAccount} onBack={() => go('address')} onNext={() => go('documents')} onEditBusiness={() => go('business')} />}
      {step === 'documents' && account && <DocumentsStep account={account} onBack={() => go('bank')} onNext={() => go('review')} />}
      {step === 'review' && account && <ReviewStep account={account} onAccount={onAccount} onEdit={go} />}
    </div>
  );
}
