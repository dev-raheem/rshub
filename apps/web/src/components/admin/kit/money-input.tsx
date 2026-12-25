'use client';

import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const base =
  'h-11 w-full rounded-xl border border-gray-300 bg-white text-sm text-navy-900 tabular-nums placeholder:text-gray-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:bg-gray-50 aria-[invalid=true]:border-danger-500';

/**
 * Rupee text input. The value is the rupee string the admin types ("1499.50"); convert with
 * rupeesInputToPaise / paiseToRupeesInput from lib/format so money stays integer paise.
 */
export const MoneyInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>>(function MoneyInput({ className, ...props }, ref) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm font-semibold text-gray-500">₹</span>
      <input ref={ref} type="text" inputMode="decimal" autoComplete="off" className={cn(base, 'pr-3.5 pl-8', className)} {...props} />
    </div>
  );
});

/** Percentage input (value typed as %, convert with percentToBps). */
export const PercentInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>>(function PercentInput({ className, ...props }, ref) {
  return (
    <div className="relative">
      <input ref={ref} type="text" inputMode="decimal" autoComplete="off" className={cn(base, 'pr-9 pl-3.5', className)} {...props} />
      <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm font-semibold text-gray-500">%</span>
    </div>
  );
});
