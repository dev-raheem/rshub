'use client';

import type { Paginated } from '@rshub/shared';
import { formatINR } from '@rshub/shared';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { SmartImage } from '@/components/ui/smart-image';
import { cn } from '@/lib/utils';
import { useAdminQuery } from '../hooks/use-admin';
import { useUrlState } from '../hooks/use-url-state';

/** Paginated admin list driven by URL search params (page + the given filter keys). */
export function usePaged<T>(path: string, keys: string[], pageSize = 20, extra: Record<string, string | number> = {}) {
  const { get, page, set } = useUrlState();
  const query: Record<string, string | number> = { page, pageSize, ...extra };
  for (const k of keys) {
    const v = get(k);
    if (v) query[k] = v;
  }
  const q = useAdminQuery<Paginated<T>>(path, query, { placeholderData: (prev) => prev });
  return { ...q, page, onPage: (p: number) => set({ page: p }, { resetPage: false }) };
}

export const money = (paise: number | null | undefined) => (paise == null ? '—' : formatINR(paise));

export function Thumb({ src, alt, className }: { src: string | null | undefined; alt: string; className?: string }) {
  return (
    <div className={cn('relative size-10 shrink-0 overflow-hidden rounded-lg border border-gray-100 bg-gray-50', className)}>
      <SmartImage src={src} alt={alt} fill sizes="40px" className="object-cover" />
    </div>
  );
}

export function TitleCell({ title, subtitle, image }: { title: ReactNode; subtitle?: ReactNode; image?: string | null }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {image !== undefined && <Thumb src={image} alt="" />}
      <div className="min-w-0">
        <div className="truncate font-semibold text-navy-900">{title}</div>
        {subtitle && <div className="truncate text-xs text-gray-500">{subtitle}</div>}
      </div>
    </div>
  );
}

/** Simple form dialog with a submit button. */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  submitLabel = 'Save',
  loading,
  onSubmit,
  children,
  size = 'md',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  submitLabel?: string;
  loading?: boolean;
  onSubmit: () => void;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      size={size}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="secondary" loading={loading} onClick={onSubmit}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        {children}
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Dialog>
  );
}

/** Generic "open dialog with a value" state. */
export function useDialog<T>() {
  const [value, setValue] = useState<T | null>(null);
  return { value, open: (v: T) => setValue(v), close: () => setValue(null), isOpen: value !== null };
}
