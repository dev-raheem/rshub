'use client';

import { CheckCircle2, MapPin } from 'lucide-react';
import { useId, useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { api, ApiError, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { isValidPincode, PINCODE_EVENT, savedPincode, type SavedPincode } from '../lib/local-lists';
import type { Serviceability } from '../lib/types';

function subscribe(cb: () => void) {
  window.addEventListener(PINCODE_EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(PINCODE_EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}
let cacheRaw: string | null = null;
let cacheVal: SavedPincode | null = null;
function snapshot(): SavedPincode | null {
  const v = savedPincode.get();
  const raw = JSON.stringify(v);
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    cacheVal = v;
  }
  return cacheVal;
}

/** The delivery PIN code saved on this device (shared by the header chip and product pages). */
export function useSavedPincode(): SavedPincode | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}

/** Check a PIN code against GET /shipping/serviceability (optionally for a product). */
export async function checkServiceability(pincode: string, productId?: string): Promise<Serviceability> {
  return api<Serviceability>('/shipping/serviceability', { query: { pincode, productId } });
}

export function PincodeDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const saved = useSavedPincode();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();

  // reset the form each time the dialog opens (state adjusted during render, not in an effect)
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setValue(saved?.pincode ?? '');
      setError(null);
    }
  }

  const submit = async () => {
    const pin = value.trim();
    if (!isValidPincode(pin)) {
      setError('Enter a valid 6-digit PIN code');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await checkServiceability(pin);
      if (!r.serviceable) {
        setError('Sorry, we do not deliver to this PIN code yet.');
        return;
      }
      savedPincode.set({ pincode: pin, label: r.deliveryEstimate });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 400 ? 'Enter a valid 6-digit PIN code' : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title="Choose your delivery location"
      description="Delivery dates, Cash on Delivery and offers depend on your PIN code."
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="space-y-4"
      >
        <Field label="PIN code" htmlFor={id} error={error}>
          <Input
            id={id}
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={6}
            placeholder="e.g. 560001"
            value={value}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 6))}
            autoFocus
          />
        </Field>
        {saved && !error && (
          <p className="flex items-center gap-1.5 text-xs text-gray-500">
            <CheckCircle2 className="size-3.5 text-success-500" aria-hidden />
            Currently delivering to {saved.pincode}
            {saved.label ? ` · ${saved.label}` : ''}
          </p>
        )}
        <Button type="submit" variant="secondary" fullWidth loading={busy}>
          Apply
        </Button>
      </form>
    </Dialog>
  );
}

export function PincodeChip({ tone = 'dark', className }: { tone?: 'dark' | 'light'; className?: string }) {
  const saved = useSavedPincode();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'inline-flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 text-left text-xs transition-colors',
          tone === 'dark' ? 'text-gray-200 hover:bg-white/10 hover:text-white' : 'text-navy-800 hover:bg-gray-100',
          className,
        )}
        aria-haspopup="dialog"
      >
        <MapPin className={cn('size-4 shrink-0', tone === 'dark' ? 'text-accent-400' : 'text-brand-600')} aria-hidden />
        <span className="truncate">
          {saved ? (
            <>
              Deliver to <strong className="font-semibold">{saved.pincode}</strong>
              {saved.label && <span className={cn('hidden sm:inline', tone === 'dark' ? 'text-gray-400' : 'text-gray-500')}> · {saved.label}</span>}
            </>
          ) : (
            <>Enter delivery PIN code</>
          )}
        </span>
      </button>
      <PincodeDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
