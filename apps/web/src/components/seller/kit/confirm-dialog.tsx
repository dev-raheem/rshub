'use client';

import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/input';

/**
 * Confirmation dialog for destructive or irreversible actions. With `reason`, the user must type a
 * reason (min length) which is passed to onConfirm.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  tone = 'danger',
  loading,
  onConfirm,
  reason,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  tone?: 'danger' | 'primary' | 'secondary';
  loading?: boolean;
  onConfirm: (reason: string) => void;
  reason?: { label: string; placeholder?: string; min?: number; max?: number };
  children?: ReactNode;
}) {
  const [text, setText] = useState('');
  const min = reason?.min ?? 3;
  const tooShort = !!reason && text.trim().length < min;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setText('');
        onOpenChange(o);
      }}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button variant={tone} loading={loading} disabled={tooShort} onClick={() => onConfirm(text.trim())}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      {reason && (
        <Field label={reason.label} htmlFor="confirm-reason" hint={`At least ${min} characters`} required>
          <Textarea id="confirm-reason" value={text} maxLength={reason.max ?? 500} placeholder={reason.placeholder} onChange={(e) => setText(e.target.value)} autoFocus />
        </Field>
      )}
    </Dialog>
  );
}
