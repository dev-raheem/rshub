'use client';

import type { OrderSummary, Paginated } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Heart, MailWarning, MapPin, Package, RotateCcw, Headphones } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { AccountMenuList, useAccountUser } from './account-shell';
import { friendlyError } from './errors';
import { firstName, greeting } from './format';
import { Alert } from './kit/alert';
import { SectionTitle } from './kit/page-header';
import { OrderCard, OrderCardSkeleton } from './orders/order-card';
import { useNow } from './use-now';
import { UserAvatar } from './user-avatar';

const QUICK_LINKS = [
  { href: '/account/orders', label: 'Orders', Icon: Package, tone: 'bg-brand-50 text-brand-600' },
  { href: '/wishlist', label: 'Wishlist', Icon: Heart, tone: 'bg-danger-50 text-danger-500' },
  { href: '/account/addresses', label: 'Addresses', Icon: MapPin, tone: 'bg-success-50 text-green-700' },
  { href: '/account/returns', label: 'Returns', Icon: RotateCcw, tone: 'bg-warning-50 text-amber-700' },
  { href: '/support', label: 'Help', Icon: Headphones, tone: 'bg-accent-50 text-accent-600' },
];

export function AccountOverview() {
  const user = useAccountUser();
  const now = useNow();
  const recent = useQuery({
    queryKey: qk.orders({ page: 1, pageSize: 3, status: '' }),
    queryFn: () => api<Paginated<OrderSummary>>('/orders', { query: { page: 1, pageSize: 3 } }),
  });

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-navy-900 via-navy-900 to-brand-800 p-5 text-white shadow-card sm:p-7">
        <div aria-hidden className="pointer-events-none absolute -top-16 -right-10 size-56 rounded-full bg-brand-500/30 blur-3xl" />
        <div className="relative flex items-center gap-4">
          <UserAvatar user={user} size={56} />
          <div className="min-w-0">
            <p className="text-sm text-gray-300">{now ? greeting(new Date(now)) : 'Hello'},</p>
            <h1 className="truncate font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{firstName(user.name)}</h1>
            <p className="mt-0.5 truncate text-sm text-gray-300">{user.email ?? user.phone}</p>
          </div>
        </div>
        <nav aria-label="Quick links" className="relative mt-6 grid grid-cols-5 gap-2 sm:gap-3">
          {QUICK_LINKS.map(({ href, label, Icon, tone }) => (
            <Link key={href} href={href} className="flex flex-col items-center gap-1.5 rounded-xl bg-white/10 px-1 py-3 text-center text-xs font-semibold ring-1 ring-white/10 transition-colors hover:bg-white/15 sm:text-sm">
              <span className={`flex size-9 items-center justify-center rounded-xl sm:size-10 ${tone}`}>
                <Icon className="size-[18px]" aria-hidden />
              </span>
              {label}
            </Link>
          ))}
        </nav>
      </section>

      {user.email && !user.emailVerified && (
        <Alert
          tone="warning"
          icon={<MailWarning />}
          title="Verify your email address"
          action={
            <Button asChild size="sm" variant="outline">
              <Link href="/account/profile">Verify now</Link>
            </Button>
          }
        >
          Confirm {user.email} to receive order receipts and recover your account.
        </Alert>
      )}

      <section>
        <SectionTitle
          action={
            <Link href="/account/orders" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline">
              View all <ArrowRight className="size-4" aria-hidden />
            </Link>
          }
        >
          Recent orders
        </SectionTitle>
        {recent.isPending ? (
          <div className="space-y-3">
            <OrderCardSkeleton />
            <OrderCardSkeleton />
          </div>
        ) : recent.isError ? (
          <ErrorState title="We couldn’t load your orders" description={friendlyError(recent.error)} onRetry={() => void recent.refetch()} />
        ) : recent.data.items.length === 0 ? (
          <div className="rounded-2xl border border-gray-200/80 bg-white shadow-card">
            <EmptyState
              icon={<Package />}
              title="No orders yet"
              description="Your orders will appear here once you shop with RSHUB."
              action={
                <Button asChild>
                  <Link href="/">Start shopping</Link>
                </Button>
              }
            />
          </div>
        ) : (
          <div className="space-y-3">
            {recent.data.items.map((o) => (
              <OrderCard key={o.id} order={o} />
            ))}
          </div>
        )}
      </section>

      <AccountMenuList />
    </div>
  );
}
