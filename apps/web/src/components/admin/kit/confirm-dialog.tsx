'use client';

import { AlertTriangle } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/input';

/**
 * Confirmation for destructive / financial actions. With `reason`, a textarea is required
 * (min length enforced) and its value is passed to onConfirm.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  tone = 'danger',
  reason,
  loading,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
  reason?: { label?: string; placeholder?: string; min?: number; max?: number; required?: boolean };
  loading?: boolean;
  onConfirm: (reason: string) => void;
  children?: ReactNode;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [touched, setTouched] = useState(false);
  const min = reason?.min ?? 3;
  const max = reason?.max ?? 500;
  const required = reason ? (reason.required ?? true) : false;
  const trimmed = text.trim();
  const invalid = required && (trimmed.length < min || trimmed.length > max);
  const close = (o: boolean) => {
    if (!o) {
      setText('');
      setTouched(false);
    }
    onOpenChange(o);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={close}
      title={title}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={() => close(false)} disabled={loading}>
            Cancel
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'secondary'}
            loading={loading}
            onClick={() => {
              setTouched(true);
              if (!invalid) onConfirm(trimmed);
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {description && (
          <div className="flex gap-3 rounded-xl bg-gray-50 p-3 text-sm text-gray-600">
            {tone === 'danger' && <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger-500" aria-hidden />}
            <div>{description}</div>
          </div>
        )}
        {children}
        {reason && (
          <Field
            label={reason.label ?? 'Reason'}
            htmlFor={`${id}-reason`}
            required={required}
            error={touched && invalid ? `Enter ${min}–${max} characters` : null}
            hint={`${trimmed.length}/${max}`}
          >
            <Textarea
              id={`${id}-reason`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={reason.placeholder}
              maxLength={max}
              aria-invalid={touched && invalid}
              autoFocus
            />
          </Field>
        )}
      </div>
    </Dialog>
  );
}

/** Small hook for "which row is being confirmed" state. */
export function useConfirm<T>() {
  const [target, setTarget] = useState<T | null>(null);
  return { target, open: (t: T) => setTarget(t), close: () => setTarget(null), isOpen: target !== null };
}
