'use client';

import { ImagePlus, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { LIMITS } from '@rshub/shared';
import { Spinner } from '@/components/ui/spinner';
import { uploadFile } from '@/lib/api';
import { friendlyError } from '../errors';

const ACCEPT = 'image/jpeg,image/png,image/webp';

/**
 * Uploads photos one by one to /uploads/images?purpose=<purpose> and reports the stored URLs.
 * Used for return evidence and review photos (max 5, 5 MB each, JPEG/PNG/WebP).
 */
export function ImagePicker({
  purpose,
  value,
  onChange,
  max = 5,
  label = 'Add photos',
  onBusyChange,
}: {
  purpose: 'review' | 'return' | 'avatar';
  value: string[];
  onChange: (urls: string[]) => void;
  max?: number;
  label?: string;
  onBusyChange?: (busy: boolean) => void;
}) {
  const inputId = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const room = max - value.length;
    const list = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > room) toast.info(`You can add up to ${max} photos.`);
    const valid = list.filter((f) => {
      if (!ACCEPT.split(',').includes(f.type)) {
        toast.error(`${f.name}: please choose a JPEG, PNG or WebP image.`);
        return false;
      }
      if (f.size > LIMITS.maxUploadBytes) {
        toast.error(`${f.name} is larger than 5 MB.`);
        return false;
      }
      return true;
    });
    if (!valid.length) return;
    setUploading((n) => n + valid.length);
    onBusyChange?.(true);
    const urls: string[] = [];
    for (const f of valid) {
      try {
        const res = await uploadFile(`/uploads/images?purpose=${purpose}`, f);
        urls.push(res.url);
      } catch (err) {
        toast.error(friendlyError(err, `Could not upload ${f.name}.`));
      } finally {
        setUploading((n) => n - 1);
      }
    }
    onBusyChange?.(false);
    if (urls.length) onChange([...value, ...urls].slice(0, max));
    if (ref.current) ref.current.value = '';
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2.5">
        {value.map((url) => (
          <div key={url} className="group relative size-20 overflow-hidden rounded-xl border border-gray-200 bg-gray-50">
            {/* eslint-disable-next-line @next/next/no-img-element -- just-uploaded preview from our own media host */}
            <img src={url} alt="Uploaded photo" className="size-full object-cover" />
            <button
              type="button"
              onClick={() => onChange(value.filter((u) => u !== url))}
              className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-navy-900/80 text-white"
              aria-label="Remove photo"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </div>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <div key={`u${i}`} className="flex size-20 items-center justify-center rounded-xl border border-dashed border-gray-300 bg-gray-50 text-brand-600">
            <Spinner className="size-5" label="Uploading photo" />
          </div>
        ))}
        {value.length + uploading < max && (
          <label
            htmlFor={inputId}
            className="flex size-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-gray-300 text-xs font-medium text-gray-500 transition-colors hover:border-brand-600 hover:text-brand-700 focus-within:ring-4 focus-within:ring-brand-100"
          >
            <ImagePlus className="size-5" aria-hidden />
            {label}
            <input ref={ref} id={inputId} type="file" accept={ACCEPT} multiple className="sr-only" onChange={(e) => void onFiles(e.target.files)} />
          </label>
        )}
      </div>
      <p className="mt-1.5 text-xs text-gray-500">Up to {max} photos · JPEG, PNG or WebP · max 5 MB each</p>
    </div>
  );
}
