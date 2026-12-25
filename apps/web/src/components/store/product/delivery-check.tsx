'use client';

import { Banknote, CheckCircle2, MapPin, Truck, XCircle } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { ApiError, errorMessage } from '@/lib/api';
import { checkServiceability, useSavedPincode } from '../header/pincode-chip';
import { isValidPincode, savedPincode } from '../lib/local-lists';
import type { Serviceability } from '../lib/types';

type State = { status: 'idle' } | { status: 'loading' } | { status: 'done'; pincode: string; result: Serviceability } | { status: 'error'; message: string };

/** PIN-code delivery check for one product: ETA and Cash on Delivery availability. */
export function DeliveryCheck({ productId, productCod }: { productId: string; productCod: boolean }) {
  const saved = useSavedPincode();
  const [value, setValue] = useState('');
  const [state, setState] = useState<State>({ status: 'idle' });
  const id = useId();

  const check = async (pin: string) => {
    if (!isValidPincode(pin)) {
      setState({ status: 'error', message: 'Enter a valid 6-digit PIN code' });
      return;
    }
    setState({ status: 'loading' });
    try {
      const result = await checkServiceability(pin, productId);
      setState({ status: 'done', pincode: pin, result });
      if (result.serviceable) savedPincode.set({ pincode: pin, label: result.deliveryEstimate });
    } catch (err) {
      setState({ status: 'error', message: err instanceof ApiError && err.status === 400 ? 'Enter a valid 6-digit PIN code' : errorMessage(err) });
    }
  };

  // auto-check the PIN code saved in the header
  const savedPin = saved?.pincode;
  const [prevSavedPin, setPrevSavedPin] = useState(savedPin);
  if (savedPin !== prevSavedPin) {
    setPrevSavedPin(savedPin);
    if (savedPin && !value) setValue(savedPin);
  }
  useEffect(() => {
    if (!savedPin) return;
    void (async () => {
      try {
        const result = await checkServiceability(savedPin, productId);
        setState((s) => (s.status === 'idle' ? { status: 'done', pincode: savedPin, result } : s));
      } catch {
        /* the shopper can check manually */
      }
    })();
  }, [savedPin, productId]);

  return (
    <section aria-labelledby={`${id}-h`} className="rounded-2xl border border-gray-100 p-4">
      <h2 id={`${id}-h`} className="flex items-center gap-2 text-sm font-bold text-navy-900">
        <MapPin className="size-4 text-brand-600" aria-hidden /> Delivery
      </h2>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void check(value.trim());
        }}
      >
        <label htmlFor={id} className="sr-only">
          Delivery PIN code
        </label>
        <input
          id={id}
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={6}
          placeholder="Enter PIN code"
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 6))}
          className="h-10 min-w-0 flex-1 rounded-xl border border-gray-300 px-3 text-sm tracking-wider focus:border-brand-600 focus:ring-4 focus:ring-brand-100 focus:outline-none"
        />
        <button
          type="submit"
          disabled={state.status === 'loading'}
          className="h-10 shrink-0 rounded-xl px-4 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50 disabled:opacity-60"
        >
          {state.status === 'loading' ? 'Checking…' : 'Check'}
        </button>
      </form>
      <div aria-live="polite" className="mt-3 text-sm">
        {state.status === 'error' && (
          <p role="alert" className="text-xs font-medium text-danger-500">
            {state.message}
          </p>
        )}
        {state.status === 'done' &&
          (state.result.serviceable ? (
            <ul className="space-y-2">
              <li className="flex items-start gap-2 text-navy-800">
                <Truck className="mt-0.5 size-4 shrink-0 text-success-500" aria-hidden />
                <span>
                  <strong className="font-semibold">{state.result.deliveryEstimate ?? `Delivery in ${state.result.etaDays ?? 3}–7 days`}</strong>
                  <span className="text-gray-500"> to {state.pincode}</span>
                </span>
              </li>
              <li className="flex items-start gap-2 text-navy-800">
                {state.result.codAvailable && productCod ? (
                  <>
                    <Banknote className="mt-0.5 size-4 shrink-0 text-success-500" aria-hidden /> Cash on Delivery available
                  </>
                ) : (
                  <>
                    <XCircle className="mt-0.5 size-4 shrink-0 text-gray-400" aria-hidden /> Cash on Delivery not available, pay online
                  </>
                )}
              </li>
            </ul>
          ) : (
            <p className="flex items-start gap-2 text-navy-800">
              <XCircle className="mt-0.5 size-4 shrink-0 text-danger-500" aria-hidden />
              Sorry, this item can&apos;t be delivered to {state.pincode} yet.
            </p>
          ))}
        {state.status === 'idle' && (
          <p className="flex items-center gap-1.5 text-xs text-gray-500">
            <CheckCircle2 className="size-3.5" aria-hidden /> Check delivery date and Cash on Delivery for your location
          </p>
        )}
      </div>
    </section>
  );
}
