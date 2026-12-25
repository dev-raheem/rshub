'use client';

import { formatINR } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, Tag } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import type { AvailableCoupon } from '../lib/types';

/** Platform offers (GET /coupons/available). Hidden when there are none or the call fails. */
export function Offers() {
  const q = useQuery({ queryKey: ['coupons', 'available'], queryFn: () => api<AvailableCoupon[]>('/coupons/available'), staleTime: 5 * 60_000 });
  const [copied, setCopied] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  if (q.isLoading)
    return (
      <div className="space-y-2" aria-busy="true" aria-label="Loading offers">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  const offers = Array.isArray(q.data) ? q.data : [];
  if (!offers.length) return null;
  const shown = all ? offers : offers.slice(0, 3);
  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      toast.success(`Code ${code} copied. Apply it at checkout.`);
      setTimeout(() => setCopied((c) => (c === code ? null : c)), 2000);
    } catch {
      toast.message(`Use code ${code} at checkout`);
    }
  };
  return (
    <section aria-labelledby="offers-h">
      <h2 id="offers-h" className="text-sm font-bold text-navy-900">
        Available offers
      </h2>
      <ul className="mt-2 space-y-2">
        {shown.map((c) => (
          <li key={c.code} className="flex items-start gap-2.5 rounded-xl bg-success-50/60 px-3 py-2.5 text-sm">
            <Tag className="mt-0.5 size-4 shrink-0 text-success-500" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-navy-900">{c.label}</p>
              <p className="mt-0.5 text-xs text-gray-600">
                {c.description ? `${c.description} · ` : ''}
                {c.minOrderPaise > 0 ? `On orders above ${formatINR(c.minOrderPaise)}` : 'No minimum order'}
                {c.firstOrderOnly ? ' · First order only' : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copy(c.code)}
              className="flex shrink-0 items-center gap-1 rounded-lg border border-dashed border-success-500 bg-white px-2 py-1 font-mono text-xs font-bold text-success-500 hover:bg-success-50"
              aria-label={`Copy coupon code ${c.code}`}
            >
              {copied === c.code ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
              {c.code}
            </button>
          </li>
        ))}
      </ul>
      {offers.length > 3 && (
        <button type="button" onClick={() => setAll((a) => !a)} className="mt-2 text-sm font-semibold text-brand-600 hover:underline">
          {all ? 'Show fewer offers' : `View ${offers.length - 3} more offer${offers.length - 3 === 1 ? '' : 's'}`}
        </button>
      )}
    </section>
  );
}
