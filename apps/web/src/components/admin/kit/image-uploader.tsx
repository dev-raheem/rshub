'use client';

import { ArrowLeft, ArrowRight, ImagePlus, Trash2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { SmartImage } from '@/components/ui/smart-image';
import { Spinner } from '@/components/ui/spinner';
import { errorMessage, uploadFile } from '@/lib/api';
import { cn } from '@/lib/utils';
import { moveItem } from '../lib/list';

export type UploadPurpose = 'product' | 'brand' | 'category' | 'banner' | 'store';

const MAX_BYTES = 8 * 1024 * 1024;
const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif';

async function uploadOne(file: File, purpose: UploadPurpose): Promise<string | null> {
  if (!ACCEPT.split(',').includes(file.type)) {
    toast.error(`${file.name}: use a JPG, PNG, WebP or AVIF image`);
    return null;
  }
  if (file.size > MAX_BYTES) {
    toast.error(`${file.name} is larger than 8 MB`);
    return null;
  }
  try {
    const res = await uploadFile(`/uploads/images?purpose=${purpose}`, file);
    return res.url;
  } catch (e) {
    toast.error(errorMessage(e, 'Upload failed'));
    return null;
  }
}

/** Single image field (logo, category image, banner). */
export function SingleImageUpload({
  value,
  onChange,
  purpose,
  label,
  aspect = 'aspect-square',
  className,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  purpose: UploadPurpose;
  label: string;
  aspect?: string;
  className?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setBusy(true);
    const url = await uploadOne(file, purpose);
    setBusy(false);
    if (url) onChange(url);
    if (input.current) input.current.value = '';
  };
  return (
    <div className={className}>
      <div className={cn('relative overflow-hidden rounded-xl border border-dashed border-gray-300 bg-gray-50', aspect)}>
        {value ? (
          <SmartImage src={value} alt={label} fill sizes="320px" className="object-contain" />
        ) : (
          <button type="button" onClick={() => input.current?.click()} className="flex size-full flex-col items-center justify-center gap-1 text-xs font-medium text-gray-500 hover:text-brand-600">
            <ImagePlus className="size-6" aria-hidden />
            Upload image
          </button>
        )}
        {busy && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/70 text-brand-600">
            <Spinner />
          </div>
        )}
      </div>
      <input ref={input} id={id} type="file" accept={ACCEPT} className="sr-only" aria-label={label} onChange={(e) => void pick(e.target.files)} />
      <div className="mt-2 flex gap-3 text-xs font-semibold">
        <button type="button" className="text-brand-600 hover:underline" onClick={() => input.current?.click()} disabled={busy}>
          {value ? 'Replace' : 'Choose file'}
        </button>
        {value && (
          <button type="button" className="text-danger-500 hover:underline" onClick={() => onChange(null)} disabled={busy}>
            Remove
          </button>
        )}
      </div>
    </div>
  );
}

export interface GalleryImage {
  url: string;
  alt?: string;
}

/** Multi-image gallery with upload, preview, remove and reorder (first image is the cover). */
export function GalleryUpload({ value, onChange, purpose, max = 10 }: { value: GalleryImage[]; onChange: (v: GalleryImage[]) => void; purpose: UploadPurpose; max?: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    const list = Array.from(files).slice(0, Math.max(0, max - value.length));
    if (list.length < files.length) toast.message(`Only ${max} images are allowed`);
    setBusy(list.length);
    const urls: string[] = [];
    for (const f of list) {
      const url = await uploadOne(f, purpose);
      if (url) urls.push(url);
      setBusy((b) => b - 1);
    }
    if (urls.length) onChange([...value, ...urls.map((url) => ({ url }))]);
    if (input.current) input.current.value = '';
  };
  return (
    <div>
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5">
        {value.map((img, i) => (
          <li key={`${img.url}-${i}`} className="group relative">
            <div className="relative aspect-square overflow-hidden rounded-xl border border-gray-200 bg-gray-50">
              <SmartImage src={img.url} alt={img.alt || `Image ${i + 1}`} fill sizes="160px" className="object-contain" />
              {i === 0 && <span className="absolute top-1.5 left-1.5 rounded-md bg-navy-900/80 px-1.5 py-0.5 text-[0.65rem] font-bold text-white">Cover</span>}
            </div>
            <div className="mt-1 flex items-center justify-center gap-1">
              <button type="button" className="rounded-md p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-30" aria-label={`Move image ${i + 1} left`} disabled={i === 0} onClick={() => onChange(moveItem(value, i, i - 1))}>
                <ArrowLeft className="size-3.5" />
              </button>
              <button type="button" className="rounded-md p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-30" aria-label={`Move image ${i + 1} right`} disabled={i === value.length - 1} onClick={() => onChange(moveItem(value, i, i + 1))}>
                <ArrowRight className="size-3.5" />
              </button>
              <button type="button" className="rounded-md p-1 text-danger-500 hover:bg-danger-50" aria-label={`Remove image ${i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>
                <Trash2 className="size-3.5" />
              </button>
            </div>
          </li>
        ))}
        {value.length < max && (
          <li>
            <button
              type="button"
              onClick={() => input.current?.click()}
              disabled={busy > 0}
              className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-gray-300 bg-gray-50 text-xs font-medium text-gray-500 hover:border-brand-600 hover:text-brand-600"
            >
              {busy > 0 ? <Spinner /> : <ImagePlus className="size-6" aria-hidden />}
              {busy > 0 ? `Uploading ${busy}…` : 'Add images'}
            </button>
          </li>
        )}
      </ul>
      <input ref={input} type="file" accept={ACCEPT} multiple className="sr-only" aria-label="Add images" onChange={(e) => void add(e.target.files)} />
    </div>
  );
}
