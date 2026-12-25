'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { supportTicketSchema, type OrderSummary, type Paginated } from '@rshub/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Headphones, LifeBuoy, MessageSquarePlus, Send } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { cn, formatDate, formatDateTime } from '@/lib/utils';
import { errorCode, fieldErrorsOf, friendlyError } from '../errors';
import { relativeTime } from '../format';
import { Alert } from '../kit/alert';
import { PageHeader } from '../kit/page-header';
import { RequireAuth } from '../kit/require-auth';
import { ak } from '../query-keys';
import { useNow } from '../use-now';
import {
  canReply,
  groupByDay,
  TICKET_FILTERS,
  TICKET_STATUS,
  ticketRef,
  type SupportTicketDetail,
  type SupportTicketSummary,
  type TicketStatus,
} from './ticket-logic';

function SupportFrame({ children }: { children: React.ReactNode }) {
  return <div className="container-page max-w-4xl py-6 sm:py-8">{children}</div>;
}

function Crumb({ items }: { items: { href?: string; label: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-3 text-sm text-gray-500">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((c, i) => (
          <li key={c.label} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="size-3.5" aria-hidden />}
            {c.href ? (
              <Link href={c.href} className="hover:text-brand-700">
                {c.label}
              </Link>
            ) : (
              <span className="font-medium text-navy-800" aria-current="page">
                {c.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

const ListSkeleton = () => (
  <div className="space-y-3" aria-busy="true" aria-label="Loading">
    {[0, 1, 2].map((i) => (
      <Skeleton key={i} className="h-24 w-full rounded-2xl" />
    ))}
  </div>
);

// ── list ─────────────────────────────────────────────────────────────────────
export function TicketsListView() {
  return (
    <SupportFrame>
      <Crumb items={[{ href: '/support', label: 'Help centre' }, { label: 'My tickets' }]} />
      <RequireAuth fallback={<ListSkeleton />}>{() => <TicketsList />}</RequireAuth>
    </SupportFrame>
  );
}

function TicketsList() {
  const now = useNow();
  const [status, setStatus] = useState<'' | TicketStatus>('');
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ak.tickets({ page, status: status || undefined }),
    queryFn: () => api<Paginated<SupportTicketSummary>>('/support/tickets', { query: { page, pageSize: 10, status: status || undefined } }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="My support tickets"
        description="Conversations with the RSHUB support team."
        action={
          <Button asChild variant="secondary">
            <Link href="/support/tickets/new">
              <MessageSquarePlus className="size-4" aria-hidden /> New ticket
            </Link>
          </Button>
        }
      />
      <div role="tablist" aria-label="Filter by status" className="no-scrollbar mb-4 flex gap-2 overflow-x-auto">
        {TICKET_FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            role="tab"
            aria-selected={status === f.value}
            onClick={() => {
              setStatus(f.value);
              setPage(1);
            }}
            className={cn(
              'h-9 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors',
              status === f.value ? 'border-brand-600 bg-brand-600 text-white' : 'border-gray-200 bg-white text-navy-800 hover:border-brand-300',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      {q.isPending ? (
        <ListSkeleton />
      ) : q.isError ? (
        <ErrorState title="We couldn’t load your tickets" description={friendlyError(q.error)} onRetry={() => void q.refetch()} />
      ) : q.data.items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<LifeBuoy />}
            title={status ? 'No tickets with this status' : 'No support tickets yet'}
            description="Have a question about an order, payment or return? Our team usually replies within 24 hours."
            action={
              <Button asChild variant="secondary">
                <Link href="/support/tickets/new">Raise a ticket</Link>
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <ul className={cn('space-y-3', q.isPlaceholderData && 'opacity-60')}>
            {q.data.items.map((t) => {
              const s = TICKET_STATUS[t.status] ?? TICKET_STATUS.OPEN;
              return (
                <li key={t.id}>
                  <Link
                    href={`/support/tickets/${t.id}`}
                    className="block rounded-2xl border border-gray-200/80 bg-white p-4 shadow-card transition-all hover:-translate-y-0.5 hover:shadow-card-hover sm:p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-navy-900">{t.subject}</p>
                        <p className="mt-0.5 text-xs text-gray-500">
                          {ticketRef(t.id)} · Opened {formatDate(t.createdAt)}
                          {t.order && <> · Order {t.order.orderNumber}</>}
                        </p>
                      </div>
                      <Badge tone={s.tone}>{s.label}</Badge>
                    </div>
                    {t.lastMessage && (
                      <p className="mt-3 line-clamp-2 text-sm text-gray-600">
                        <span className="font-semibold text-navy-800">{t.lastMessage.isStaff ? 'RSHUB Support: ' : 'You: '}</span>
                        {t.lastMessage.body}
                      </p>
                    )}
                    <p className="mt-2 text-xs text-gray-500">
                      {t.messageCount} {t.messageCount === 1 ? 'message' : 'messages'} · Updated {now ? relativeTime(t.updatedAt, now) : formatDate(t.updatedAt)}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Pagination className="mt-6" page={q.data.page} totalPages={q.data.totalPages} onPage={setPage} />
        </>
      )}
    </>
  );
}

// ── new ticket ───────────────────────────────────────────────────────────────
type TicketForm = z.input<typeof supportTicketSchema>;

export function NewTicketView() {
  return (
    <SupportFrame>
      <Crumb items={[{ href: '/support', label: 'Help centre' }, { href: '/support/tickets', label: 'My tickets' }, { label: 'New ticket' }]} />
      <RequireAuth fallback={<Skeleton className="h-96 w-full rounded-2xl" />}>{() => <NewTicketForm />}</RequireAuth>
    </SupportFrame>
  );
}

function NewTicketForm() {
  const router = useRouter();
  const qc = useQueryClient();
  const params = useSearchParams();
  const presetOrder = params.get('orderId') ?? '';
  const orders = useQuery({
    queryKey: ak.orderOptions,
    queryFn: () => api<Paginated<OrderSummary>>('/orders', { query: { page: 1, pageSize: 50 } }),
    staleTime: 60_000,
  });
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<TicketForm>({ resolver: zodResolver(supportTicketSchema), defaultValues: { subject: '', message: '', orderId: presetOrder || undefined } });

  const create = useMutation({
    mutationFn: (body: TicketForm) => api<SupportTicketDetail>('/support/tickets', { method: 'POST', body: { ...body, orderId: body.orderId || undefined } }),
    onSuccess: (t) => {
      void qc.invalidateQueries({ queryKey: ['support'] });
      qc.setQueryData(ak.ticket(t.id), t);
      toast.success(`Ticket ${ticketRef(t.id)} created. We’ll reply soon.`);
      router.replace(`/support/tickets/${t.id}`);
    },
    onError: (err) => {
      const fe = fieldErrorsOf(err);
      let mapped = false;
      for (const k of ['subject', 'message', 'orderId'] as const) {
        if (fe[k]) {
          setError(k, { message: fe[k] });
          mapped = true;
        }
      }
      if (errorCode(err) === 'NOT_FOUND') setError('orderId', { message: 'We couldn’t find that order on your account.' });
      else if (!mapped) toast.error(friendlyError(err));
    },
  });

  const presetMissing = presetOrder && orders.data && !orders.data.items.some((o) => o.id === presetOrder);

  return (
    <>
      <PageHeader title="Raise a support ticket" description="Tell us what happened. Including your order helps us resolve it faster." />
      <Card>
        <CardBody>
          <form
            noValidate
            onSubmit={handleSubmit((v) => create.mutate({ ...v, orderId: v.orderId || undefined }))}
            className="grid gap-5"
          >
            <Field label="Related order (optional)" htmlFor="orderId" error={errors.orderId?.message}>
              <Select id="orderId" disabled={orders.isPending} {...register('orderId', { setValueAs: (v: string) => v || undefined })}>
                <option value="">{orders.isPending ? 'Loading your orders…' : 'Not about a specific order'}</option>
                {presetMissing && <option value={presetOrder}>Selected order</option>}
                {orders.data?.items.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber} · {formatDate(o.placedAt)} · {o.previewItems[0]?.title ?? `${o.itemCount} items`}
                  </option>
                ))}
              </Select>
              {orders.isError && <p className="mt-1.5 text-xs text-gray-500">We couldn’t load your orders. You can still send the ticket.</p>}
            </Field>
            <Field label="Subject" htmlFor="subject" required error={errors.subject?.message}>
              <Input id="subject" maxLength={150} placeholder="e.g. Item arrived damaged" aria-invalid={!!errors.subject} {...register('subject')} />
            </Field>
            <Field label="How can we help?" htmlFor="message" required error={errors.message?.message} hint="Up to 4,000 characters. Please don’t share card numbers, CVV or OTPs.">
              <Textarea id="message" rows={6} maxLength={4000} aria-invalid={!!errors.message} {...register('message')} />
            </Field>
            <div className="flex flex-wrap gap-3">
              <Button type="submit" variant="secondary" loading={create.isPending}>
                <Send className="size-4" aria-hidden /> Submit ticket
              </Button>
              <Button asChild variant="ghost">
                <Link href="/support">Cancel</Link>
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </>
  );
}

// ── detail ───────────────────────────────────────────────────────────────────
export function TicketDetailView() {
  return (
    <SupportFrame>
      <Crumb items={[{ href: '/support', label: 'Help centre' }, { href: '/support/tickets', label: 'My tickets' }, { label: 'Ticket' }]} />
      <RequireAuth fallback={<Skeleton className="h-[28rem] w-full rounded-2xl" />}>{() => <TicketDetail />}</RequireAuth>
    </SupportFrame>
  );
}

function TicketDetail() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [body, setBody] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const q = useQuery({
    queryKey: ak.ticket(id),
    queryFn: () => api<SupportTicketDetail>(`/support/tickets/${encodeURIComponent(id)}`),
    refetchInterval: 30_000,
  });
  const reply = useMutation({
    mutationFn: (text: string) => api<SupportTicketDetail>(`/support/tickets/${encodeURIComponent(id)}/messages`, { method: 'POST', body: { body: text } }),
    onSuccess: (t) => {
      qc.setQueryData(ak.ticket(id), t);
      void qc.invalidateQueries({ queryKey: ['support', 'tickets'] });
      setBody('');
      toast.success('Reply sent');
    },
    onError: (err) => {
      if (errorCode(err) === 'TICKET_CLOSED') {
        toast.error('This ticket is closed. Please raise a new ticket.');
        void q.refetch();
      } else toast.error(friendlyError(err));
    },
  });
  const count = q.data?.messages.length ?? 0;
  useEffect(() => {
    if (count) endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [count]);

  if (q.isPending) return <Skeleton className="h-[28rem] w-full rounded-2xl" />;
  if (q.isError) {
    return errorCode(q.error) === 'NOT_FOUND' ? (
      <Card>
        <EmptyState
          icon={<LifeBuoy />}
          title="Ticket not found"
          description="It may belong to a different account."
          action={
            <Button asChild variant="secondary">
              <Link href="/support/tickets">All tickets</Link>
            </Button>
          }
        />
      </Card>
    ) : (
      <ErrorState title="We couldn’t load this ticket" description={friendlyError(q.error)} onRetry={() => void q.refetch()} />
    );
  }

  const t = q.data;
  const s = TICKET_STATUS[t.status] ?? TICKET_STATUS.OPEN;
  const open = canReply(t.status);
  const trimmed = body.trim();

  return (
    <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-navy-900">{t.subject}</h1>
          <p className="mt-1 text-sm text-gray-500">
            {ticketRef(t.id)} · Opened {formatDateTime(t.createdAt)}
            {t.order && (
              <>
                {' '}
                · Order{' '}
                <Link href={`/account/orders/${t.order.id}`} className="font-semibold text-brand-600 hover:underline">
                  {t.order.orderNumber}
                </Link>
              </>
            )}
          </p>
        </div>
        <Badge tone={s.tone} className="text-sm">
          {s.label}
        </Badge>
      </div>
      <Alert tone={t.status === 'CLOSED' ? 'warning' : 'info'} className="mb-4">
        {s.help}
      </Alert>
      <Card className="overflow-hidden">
        <div className="max-h-[60vh] space-y-5 overflow-y-auto bg-gray-50/60 p-4 sm:p-6" aria-live="polite">
          {groupByDay(t.messages).map((g) => (
            <section key={g.day} aria-label={g.day} className="space-y-3">
              <p className="text-center text-xs font-semibold text-gray-400">{g.day}</p>
              {g.items.map((m) => (
                <div key={m.id} className={cn('flex gap-2.5', m.isStaff ? 'justify-start' : 'justify-end')}>
                  {m.isStaff && (
                    <span className="mt-5 flex size-8 shrink-0 items-center justify-center rounded-full bg-navy-900 text-white" aria-hidden>
                      <Headphones className="size-4" />
                    </span>
                  )}
                  <div className={cn('max-w-[85%] sm:max-w-[75%]', !m.isStaff && 'text-right')}>
                    <p className="mb-1 text-xs text-gray-500">
                      <span className="font-semibold text-navy-800">{m.isStaff ? m.authorName : 'You'}</span> ·{' '}
                      {new Date(m.createdAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}
                    </p>
                    <div
                      className={cn(
                        'rounded-2xl px-4 py-2.5 text-left text-sm whitespace-pre-line',
                        m.isStaff ? 'rounded-tl-sm border border-gray-200 bg-white text-navy-900' : 'rounded-tr-sm bg-brand-600 text-white',
                      )}
                    >
                      {m.body}
                    </div>
                  </div>
                </div>
              ))}
            </section>
          ))}
          <div ref={endRef} />
        </div>
        {open ? (
          <form
            className="border-t border-gray-100 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (trimmed) reply.mutate(trimmed);
            }}
          >
            <label htmlFor="reply" className="sr-only">
              Your reply
            </label>
            <Textarea
              id="reply"
              rows={3}
              maxLength={4000}
              placeholder={t.status === 'RESOLVED' ? 'Still need help? Reply to reopen this ticket…' : 'Write a reply…'}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && trimmed) reply.mutate(trimmed);
              }}
            />
            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="text-xs text-gray-500">{body.length}/4000</p>
              <Button type="submit" variant="secondary" loading={reply.isPending} disabled={!trimmed}>
                <Send className="size-4" aria-hidden /> Send reply
              </Button>
            </div>
          </form>
        ) : (
          <div className="border-t border-gray-100 p-4 text-center">
            <Button asChild variant="secondary">
              <Link href={t.order ? `/support/tickets/new?orderId=${encodeURIComponent(t.order.id)}` : '/support/tickets/new'}>Raise a new ticket</Link>
            </Button>
          </div>
        )}
      </Card>
    </>
  );
}
