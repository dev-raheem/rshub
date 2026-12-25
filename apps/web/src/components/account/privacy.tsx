'use client';

import type { SessionUser } from '@rshub/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, Eraser, ShieldCheck, Sparkles, UserX } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Textarea } from '@/components/ui/input';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { useAccountUser } from './account-shell';
import { friendlyError } from './errors';
import { Alert } from './kit/alert';
import { ConfirmDialog } from './kit/confirm-dialog';
import { PageHeader } from './kit/page-header';
import { Switch } from './kit/switch';
import { exportFilename } from './security-logic';

export function PrivacyView() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Privacy & data"
        description="You control how RSHUB uses your data. These choices follow India’s Digital Personal Data Protection Act, 2023."
      />
      <PersonalisationCard />
      <HistoryCard />
      <ExportCard />
      <DeletionCard />
    </div>
  );
}

function Row({ icon, title, children, action }: { icon: React.ReactNode; title: string; children: React.ReactNode; action: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 [&_svg]:size-5" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-bold text-navy-900">{title}</h2>
        <div className="mt-0.5 text-sm text-gray-600">{children}</div>
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}

function PersonalisationCard() {
  const user = useAccountUser();
  const qc = useQueryClient();
  const toggle = useMutation({
    mutationFn: (personalizationEnabled: boolean) =>
      api<{ personalizationEnabled: boolean }>('/me/privacy', { method: 'PUT', body: { personalizationEnabled } }),
    onSuccess: ({ personalizationEnabled }) => {
      qc.setQueryData<SessionUser | null>(qk.session, (u) => (u ? { ...u, personalizationEnabled } : u));
      void qc.invalidateQueries({ queryKey: qk.session });
      void qc.invalidateQueries({ queryKey: ['me', 'profile'] });
      void qc.invalidateQueries({ queryKey: ['recommendations'] });
      toast.success(personalizationEnabled ? 'Personalised recommendations turned on' : 'Personalisation turned off and viewing history cleared');
    },
    onError: (err) => toast.error(friendlyError(err)),
  });
  const checked = toggle.isPending ? !!toggle.variables : user.personalizationEnabled;

  return (
    <Card>
      <CardBody>
        <Row
          icon={<Sparkles />}
          title="Personalised recommendations"
          action={
            <div className="flex items-center gap-3">
              <label htmlFor="personalization" className="text-sm font-medium text-navy-800">
                {checked ? 'On' : 'Off'}
              </label>
              <Switch id="personalization" checked={checked} disabled={toggle.isPending} onCheckedChange={(v) => toggle.mutate(v)} />
            </div>
          }
        >
          Use the products you view to tailor “Recommended for you” and “Recently viewed”. Turning this off also deletes your viewing
          history.
        </Row>
      </CardBody>
    </Card>
  );
}

function HistoryCard() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const clear = useMutation({
    mutationFn: () => api('/me/history', { method: 'DELETE' }),
    onSuccess: () => {
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ['recommendations'] });
      void qc.invalidateQueries({ queryKey: ['recently-viewed'] });
      toast.success('Browsing history cleared');
    },
    onError: (err) => toast.error(friendlyError(err)),
  });
  return (
    <Card>
      <CardBody>
        <Row
          icon={<Eraser />}
          title="Browsing history"
          action={
            <Button variant="outline" onClick={() => setOpen(true)}>
              Clear history
            </Button>
          }
        >
          Remove the list of products you’ve viewed. Your orders, wishlist and reviews are not affected.
        </Row>
      </CardBody>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Clear browsing history?"
        description="Recently viewed products and the signals we use for recommendations will be deleted. This can’t be undone."
        confirmLabel="Clear history"
        loading={clear.isPending}
        onConfirm={() => clear.mutate()}
      />
    </Card>
  );
}

function ExportCard() {
  const user = useAccountUser();
  const download = useMutation({
    mutationFn: async () => {
      const data = await api<unknown>('/me/data-export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = exportFilename(null, user.id);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    onSuccess: () => toast.success('Your data export has been downloaded'),
    onError: (err) => toast.error(friendlyError(err)),
  });
  return (
    <Card>
      <CardBody>
        <Row
          icon={<Download />}
          title="Download my data"
          action={
            <Button variant="outline" loading={download.isPending} onClick={() => download.mutate()}>
              <Download className="size-4" aria-hidden /> Download (JSON)
            </Button>
          }
        >
          A machine-readable copy of your profile, addresses, orders, reviews, wishlist and notifications.
        </Row>
      </CardBody>
    </Card>
  );
}

function DeletionCard() {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [requested, setRequested] = useState<{ id: string; status: string } | null>(null);
  const request = useMutation({
    mutationFn: () => api<{ id: string; status: string }>('/me/data-requests', { method: 'POST', body: { type: 'DELETE', note: note.trim() || undefined } }),
    onSuccess: (r) => {
      setRequested(r);
      setOpen(false);
      setNote('');
      toast.success('Account deletion request received');
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  return (
    <Card className="border-red-100">
      <CardHeader title="Delete my account" />
      <CardBody className="space-y-4 pt-0">
        {requested ? (
          <Alert tone="success" title="We’ve received your deletion request">
            Our privacy team will verify it and confirm by email. Reference: <span className="font-mono text-xs">{requested.id}</span> · Status:{' '}
            {requested.status.toLowerCase()}
          </Alert>
        ) : (
          <Row
            icon={<UserX />}
            title="Request account deletion"
            action={
              <Button variant="danger" onClick={() => setOpen(true)}>
                Request deletion
              </Button>
            }
          >
            Permanently erase your personal data from RSHUB. Our team reviews each request, usually within 30 days.
          </Row>
        )}
        <p className="flex items-start gap-2 text-xs text-gray-500">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Questions about your data? <Link href="/support" className="font-semibold text-brand-600 hover:underline">Contact support</Link>
        </p>
      </CardBody>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Delete your RSHUB account?"
        confirmLabel="Submit deletion request"
        loading={request.isPending}
        onConfirm={() => request.mutate()}
      >
        <div className="space-y-3 text-sm text-gray-600">
          <p>When your request is approved we will delete your profile, addresses, wishlist, browsing history and saved preferences, and you will be signed out everywhere.</p>
          <Alert tone="warning" title="Some records must be kept">
            Indian tax and consumer laws require us to retain invoices and order records (including GST details) for up to 8 years. These are kept securely and used only for legal and accounting purposes.
          </Alert>
          <p>Open orders, returns or refunds should be completed first.</p>
          <Field label="Tell us why (optional)" htmlFor="deletion-note">
            <Textarea id="deletion-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      </ConfirmDialog>
    </Card>
  );
}
