'use client';

import type { SessionUser } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { Package, Search, ShoppingBag, User } from 'lucide-react';
import { Dialog as D } from 'radix-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Spinner } from '@/components/ui/spinner';
import { api } from '@/lib/api';
import { cn, formatINR } from '@/lib/utils';
import { ak } from '../hooks/use-admin';
import { asItems } from '../lib/list';
import type { AdminCustomerListItem, AdminOrderRow, ManagedProductListItem } from '../lib/types';

interface Hit {
  key: string;
  href: string;
  title: string;
  meta: string;
  icon: ReactNode;
  group: string;
}

/** ⌘K quick jump: order number / product / customer, limited to what the user may view. */
export function GlobalSearch({ user, trigger }: { user: SessionUser; trigger: (open: () => void) => ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [cursor, setCursor] = useState(0);
  const can = (p: string) => user.permissions.includes(p as SessionUser['permissions'][number]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);

  const enabled = open && q.length >= 2;
  const orders = useQuery({
    queryKey: ak('gs-orders', q),
    queryFn: () => api<{ items: AdminOrderRow[] }>('/admin/orders', { query: { q, pageSize: 5 } }).then(asItems),
    enabled: enabled && can('orders.read'),
  });
  const products = useQuery({
    queryKey: ak('gs-products', q),
    queryFn: () => api<{ items: ManagedProductListItem[] }>('/admin/products', { query: { q, pageSize: 5 } }).then(asItems),
    enabled: enabled && can('catalog.read'),
  });
  const customers = useQuery({
    queryKey: ak('gs-customers', q),
    queryFn: () => api<{ items: AdminCustomerListItem[] }>('/admin/customers', { query: { q, pageSize: 5 } }).then(asItems),
    enabled: enabled && can('customers.read'),
  });

  const hits: Hit[] = enabled
    ? [
        ...(orders.data ?? []).map((o) => ({
          key: `o${o.id}`,
          href: `/admin/orders/${o.id}`,
          title: o.orderNumber,
          meta: `${o.customer.name} · ${formatINR(o.totalPaise)}`,
          icon: <ShoppingBag className="size-4" />,
          group: 'Orders',
        })),
        ...(products.data ?? []).map((p) => ({
          key: `p${p.id}`,
          href: `/admin/products/${p.id}`,
          title: p.title,
          meta: `${p.seller.storeName} · ${p.status.toLowerCase().replace('_', ' ')}`,
          icon: <Package className="size-4" />,
          group: 'Products',
        })),
        ...(customers.data ?? []).map((c) => ({
          key: `c${c.id}`,
          href: `/admin/customers/${c.id}`,
          title: c.name,
          meta: c.email ?? c.phone ?? '',
          icon: <User className="size-4" />,
          group: 'Customers',
        })),
      ]
    : [];
  const loading = enabled && (orders.isFetching || products.isFetching || customers.isFetching);
  const go = (h: Hit | undefined) => {
    if (!h) return;
    setOpen(false);
    setText('');
    router.push(h.href);
  };

  return (
    <>
      {trigger(() => setOpen(true))}
      <D.Root open={open} onOpenChange={setOpen}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-50 bg-navy-950/40 backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
          <D.Content className="fixed top-[12vh] left-1/2 z-50 w-[calc(100%-1.5rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl bg-white shadow-pop data-[state=open]:animate-pop">
            <D.Title className="sr-only">Search RSHUB Admin</D.Title>
            <D.Description className="sr-only">Jump to an order, product or customer</D.Description>
            <div className="flex items-center gap-3 border-b border-gray-100 px-4">
              <Search className="size-5 text-gray-400" aria-hidden />
              <input
                autoFocus
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setCursor(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setCursor((c) => Math.min(c + 1, hits.length - 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setCursor((c) => Math.max(c - 1, 0));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    go(hits[cursor]);
                  }
                }}
                placeholder="Order number, product name, customer email or phone…"
                aria-label="Search"
                role="combobox"
                aria-expanded={hits.length > 0}
                aria-controls="admin-search-results"
                className="h-14 flex-1 bg-transparent text-sm text-navy-900 outline-none placeholder:text-gray-400"
              />
              {loading && <Spinner className="size-4 text-brand-600" />}
            </div>
            <div id="admin-search-results" role="listbox" className="max-h-[60vh] overflow-y-auto p-2">
              {!enabled ? (
                <p className="px-3 py-6 text-center text-sm text-gray-500">Type at least 2 characters. Use ↑ ↓ and Enter to jump.</p>
              ) : hits.length === 0 && !loading ? (
                <p className="px-3 py-6 text-center text-sm text-gray-500">No matches for “{q}”.</p>
              ) : (
                hits.map((h, i) => (
                  <div key={h.key}>
                    {(i === 0 || hits[i - 1]!.group !== h.group) && <p className="px-3 pt-2 pb-1 text-[0.68rem] font-bold tracking-wider text-gray-400 uppercase">{h.group}</p>}
                    <button
                      type="button"
                      role="option"
                      aria-selected={i === cursor}
                      onMouseEnter={() => setCursor(i)}
                      onClick={() => go(h)}
                      className={cn('flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left', i === cursor ? 'bg-brand-50' : 'hover:bg-gray-50')}
                    >
                      <span className="flex size-8 items-center justify-center rounded-lg bg-gray-100 text-gray-600">{h.icon}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-navy-900">{h.title}</span>
                        <span className="block truncate text-xs text-gray-500">{h.meta}</span>
                      </span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </D.Content>
        </D.Portal>
      </D.Root>
    </>
  );
}
