'use client';

import { LIMITS } from '@rshub/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, FileCheck2, FileText, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { api, errorMessage, uploadFile } from '@/lib/api';
import { cn, formatDate } from '@/lib/utils';
import { ConfirmDialog } from '../kit/confirm-dialog';
import { SectionCard } from '../kit/section-card';
import { StatusBadge } from '../kit/status-badge';
import { sk } from '../lib/keys';
import { DOC_STATUS_LABELS, DOC_TYPE_LABELS } from '../lib/labels';
import { canEditOnboarding, docStatusFor, formatBytes, requiredDocTypes } from '../lib/onboarding';
import type { KycDocType, SellerAccount, SellerDocumentView, UploadedPrivateFile } from '../lib/types';

const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';
const HINTS: Record<KycDocType, string> = {
  PAN: 'Clear scan or photo of the business / proprietor PAN card.',
  CANCELLED_CHEQUE: 'A cancelled cheque or bank statement page showing the account holder, number and IFSC.',
  GSTIN_CERT: 'GST registration certificate (Form REG-06) for the GSTIN you entered.',
  ADDRESS_PROOF: 'Optional: utility bill, rent agreement or shop licence for your pickup address.',
  OTHER: 'Any other supporting document.',
};

export function DocumentsStep({ account, onBack, onNext }: { account: SellerAccount; onBack: () => void; onNext: () => void }) {
  const required = requiredDocTypes(account.gstin);
  const types: KycDocType[] = [...required, 'ADDRESS_PROOF'];
  const editable = canEditOnboarding(account.status);
  const missing = required.filter((t) => ['MISSING', 'REJECTED'].includes(docStatusFor(account.documents, t)));

  return (
    <SectionCard
      title={<span className="flex items-center gap-2"><FileCheck2 className="size-5 text-brand-600" aria-hidden /> KYC documents</span>}
      description="PDF, JPEG, PNG or WebP up to 5 MB each. Documents are stored privately and only seen by our verification team."
    >
      <div className="grid gap-4 md:grid-cols-2">
        {types.map((t) => (
          <DocCard key={t} type={t} required={required.includes(t)} docs={account.documents.filter((d) => d.type === t)} editable={editable} />
        ))}
      </div>
      <div className="mt-6 flex flex-col-reverse gap-3 border-t border-gray-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <Button type="button" variant="ghost" onClick={onBack}>
          <ArrowLeft className="size-4" /> Back
        </Button>
        <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
          {missing.length > 0 && <p className="text-sm text-gray-500">Still needed: {missing.map((m) => DOC_TYPE_LABELS[m]).join(', ')}</p>}
          <Button type="button" variant="secondary" onClick={onNext} disabled={missing.length > 0}>
            Review application <ArrowRight className="size-4" />
          </Button>
        </div>
      </div>
    </SectionCard>
  );
}

function DocCard({ type, required, docs, editable }: { type: KycDocType; required: boolean; docs: SellerDocumentView[]; editable: boolean }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [toDelete, setToDelete] = useState<SellerDocumentView | null>(null);
  const status = docStatusFor(docs, type);

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const up = await uploadFile<UploadedPrivateFile>('/uploads/kyc', file);
      return api<SellerDocumentView>('/seller/documents', { method: 'POST', body: { type, key: up.key, fileName: up.fileName, mimeType: up.mimeType, sizeBytes: up.sizeBytes } });
    },
    onSuccess: async () => {
      toast.success(`${DOC_TYPE_LABELS[type]} uploaded`);
      await qc.invalidateQueries({ queryKey: sk.me });
    },
    onError: (e) => toast.error(errorMessage(e, 'Upload failed. Please try again.')),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/seller/documents/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success('Document removed');
      setToDelete(null);
      await qc.invalidateQueries({ queryKey: sk.me });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const onFile = (f: File | undefined) => {
    if (!f) return;
    if (f.size > LIMITS.maxUploadBytes) return toast.error('File is larger than 5 MB.');
    if (!ACCEPT.split(',').includes(f.type)) return toast.error('Upload a PDF, JPEG, PNG or WebP file.');
    upload.mutate(f);
  };

  return (
    <div className={cn('rounded-2xl border p-4', status === 'REJECTED' ? 'border-danger-500/40 bg-danger-50/30' : 'border-gray-200')}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-navy-900">
            {DOC_TYPE_LABELS[type]} {required ? <span className="text-danger-500">*</span> : <span className="font-normal text-gray-400">(optional)</span>}
          </h3>
          <p className="mt-0.5 text-xs text-gray-500">{HINTS[type]}</p>
        </div>
        <StatusBadge status={status === 'MISSING' ? 'NEUTRAL' : status} label={DOC_STATUS_LABELS[status]} className="shrink-0" />
      </div>
      {docs.length > 0 && (
        <ul className="mt-3 space-y-2">
          {docs.map((d) => (
            <li key={d.id} className="rounded-xl bg-gray-50 px-3 py-2">
              <div className="flex items-center gap-2">
                <FileText className="size-4 shrink-0 text-gray-400" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-navy-900">{d.fileName}</p>
                  <p className="text-xs text-gray-500">
                    {formatBytes(d.sizeBytes)} · {formatDate(d.uploadedAt)} · {DOC_STATUS_LABELS[d.status]}
                  </p>
                </div>
                {editable && (
                  <button type="button" onClick={() => setToDelete(d)} className="rounded-lg p-1.5 text-gray-400 hover:bg-danger-50 hover:text-danger-500" aria-label={`Delete ${d.fileName}`}>
                    <Trash2 className="size-4" />
                  </button>
                )}
              </div>
              {d.status === 'REJECTED' && d.reviewNote && <p className="mt-1.5 text-xs font-medium text-danger-500">Reason: {d.reviewNote}</p>}
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <>
          <input ref={input} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
          <Button type="button" variant={status === 'MISSING' || status === 'REJECTED' ? 'subtle' : 'outline'} size="sm" className="mt-3" loading={upload.isPending} onClick={() => input.current?.click()}>
            <Upload className="size-4" /> {docs.length > 0 ? 'Upload another' : 'Upload file'}
          </Button>
        </>
      )}
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Delete this document?"
        description={toDelete ? `${toDelete.fileName} will be permanently removed.` : undefined}
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete.id)}
      />
    </div>
  );
}
