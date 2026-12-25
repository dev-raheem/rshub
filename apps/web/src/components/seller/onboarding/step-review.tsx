'use client';

import { stateName } from '@rshub/shared';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Circle, Pencil, Send } from 'lucide-react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { api, ApiError, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Masked } from '../kit/masked';
import { SectionCard } from '../kit/section-card';
import { BUSINESS_TYPE_LABELS, DOC_STATUS_LABELS, DOC_TYPE_LABELS } from '../lib/labels';
import type { WizardStep } from '../lib/onboarding';
import type { KycDocType, SellerAccount } from '../lib/types';

export function ReviewStep({ account, onAccount, onEdit }: { account: SellerAccount; onAccount: (a: SellerAccount) => void; onEdit: (s: WizardStep) => void }) {
  const submit = useMutation({
    mutationFn: () => api<SellerAccount>('/seller/submit', { method: 'POST' }),
    onSuccess: (a) => {
      onAccount(a);
      toast.success('Application submitted for verification');
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'KYC_DOCUMENTS_MISSING') {
        const missing = ((e.details as { missing?: KycDocType[] } | undefined)?.missing ?? []).map((m) => DOC_TYPE_LABELS[m]);
        toast.error(missing.length ? `Upload these documents first: ${missing.join(', ')}` : e.message);
        onEdit('documents');
      } else toast.error(errorMessage(e));
    },
  });
  const a = account;
  return (
    <div className="space-y-5">
      {a.status === 'REJECTED' && a.rejectionReason && (
        <div role="alert" className="rounded-2xl border border-danger-500/30 bg-danger-50/60 p-4">
          <p className="text-xs font-bold tracking-wider text-danger-500 uppercase">Changes requested by RSHUB</p>
          <p className="mt-1 text-sm whitespace-pre-line text-navy-900">{a.rejectionReason}</p>
        </div>
      )}
      <div className="grid gap-5 md:grid-cols-2">
        <Summary title="Business" onEdit={() => onEdit('business')}>
          <Row k="Store name" v={a.storeName} />
          <Row k="Legal name" v={a.legalName} />
          <Row k="Business type" v={BUSINESS_TYPE_LABELS[a.businessType]} />
          <Row k="GSTIN" v={a.gstin ?? 'Not registered'} />
          <Row k="PAN" v={<Masked value={a.panMasked} label="PAN" />} />
          <Row k="Contact" v={`${a.email} · ${a.phone}`} />
        </Summary>
        <div className="space-y-5">
          <Summary title="Pickup address" onEdit={() => onEdit('address')}>
            <p className="text-sm text-navy-900">
              {a.pickupAddress.line1}
              {a.pickupAddress.line2 && `, ${a.pickupAddress.line2}`}, {a.pickupAddress.city}, {stateName(a.pickupAddress.state)} – {a.pickupAddress.pincode}
            </p>
          </Summary>
          <Summary title="Bank account" onEdit={() => onEdit('bank')}>
            <Row k="Holder" v={a.bank.accountHolder} />
            <Row k="Account" v={<Masked value={a.bank.accountNumberMasked} label="Account number" />} />
            <Row k="IFSC" v={`${a.bank.ifsc} · ${a.bank.bankName}`} />
          </Summary>
        </div>
      </div>
      <SectionCard title="Checklist" action={<Button variant="ghost" size="sm" onClick={() => onEdit('documents')}><Pencil className="size-4" /> Documents</Button>}>
        <ul className="grid gap-3 sm:grid-cols-2">
          {a.checklist.items
            .filter((i) => i.key !== 'SUBMITTED' && i.key !== 'APPROVED')
            .map((i) => (
              <li key={i.key} className="flex items-start gap-2.5">
                {i.done ? <CheckCircle2 className="mt-0.5 size-5 text-success-500" aria-hidden /> : <Circle className="mt-0.5 size-5 text-gray-300" aria-hidden />}
                <div>
                  <p className={cn('text-sm', i.done ? 'font-medium text-navy-900' : 'text-gray-600')}>{i.label}</p>
                  {i.documentStatus && <p className="text-xs text-gray-500">{DOC_STATUS_LABELS[i.documentStatus]}</p>}
                </div>
              </li>
            ))}
        </ul>
      </SectionCard>
      <div className="flex flex-col gap-3 rounded-2xl border border-gray-200/80 bg-white p-5 shadow-card sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-xl text-sm text-gray-600">
          By submitting, you confirm the details and documents are accurate and agree to RSHUB’s seller terms. Our team will verify your application and notify you of the decision.
        </p>
        <Button size="lg" variant="primary" disabled={!a.checklist.canSubmit} loading={submit.isPending} onClick={() => submit.mutate()}>
          <Send className="size-4" /> {a.status === 'REJECTED' ? 'Resubmit application' : 'Submit for verification'}
        </Button>
      </div>
    </div>
  );
}

function Summary({ title, onEdit, children }: { title: string; onEdit: () => void; children: ReactNode }) {
  return (
    <SectionCard
      title={title}
      action={
        <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Edit ${title}`}>
          <Pencil className="size-4" /> View
        </Button>
      }
    >
      <dl className="space-y-2">{children}</dl>
    </SectionCard>
  );
}

function Row({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 text-sm">
      <dt className="text-gray-500">{k}</dt>
      <dd className="text-right font-medium break-all text-navy-900">{v}</dd>
    </div>
  );
}
