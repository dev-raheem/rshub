'use client';

import type { AiChatResponse, ProductCard } from '@rshub/shared';
import { useMutation } from '@tanstack/react-query';
import { Bot, LogIn, Send, Sparkles, TicketCheck } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Price } from '@/components/ui/price';
import { Skeleton } from '@/components/ui/skeleton';
import { SmartImage } from '@/components/ui/smart-image';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { asApiError, friendlyError } from '../errors';
import { loginHref } from '../kit/require-auth';
import { useSessionState } from '../session';
import { useHydrated } from '../use-hydrated';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  products?: ProductCard[];
  escalated?: boolean;
}

const SUGGESTIONS = ['Where is my latest order?', 'How do I return an item?', 'When will I get my refund?', 'Cancel an item from my order'];

/** Friendly copy when the assistant itself is unavailable (503/502) or not configured. */
export function chatErrorText(err: unknown): string {
  const e = asApiError(err);
  if (e && (e.status === 503 || e.status === 502 || e.code === 'INTEGRATION_NOT_CONFIGURED' || e.code === 'AI_UNAVAILABLE')) {
    return 'Our AI assistant is unavailable right now. Please raise a support ticket and our team will get back to you.';
  }
  if (e?.code === 'RATE_LIMITED') return 'You’re sending messages quickly. Please wait a moment and try again.';
  return friendlyError(err);
}

let seq = 0;
const nextId = () => `m${++seq}`;

export function SupportChat() {
  const hydrated = useHydrated();
  const { user, status } = useSessionState();
  const pathname = usePathname();

  return (
    <section aria-labelledby="support-chat-title" className="flex h-full flex-col overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-card">
      <header className="flex items-center gap-3 bg-gradient-to-r from-navy-900 to-brand-800 px-5 py-4 text-white">
        <span className="flex size-10 items-center justify-center rounded-xl bg-white/15" aria-hidden>
          <Sparkles className="size-5" />
        </span>
        <div>
          <h2 id="support-chat-title" className="font-bold">
            RSHUB Assistant
          </h2>
          <p className="text-xs text-white/75">Instant answers about your orders, returns and refunds</p>
        </div>
      </header>
      {!hydrated || status === 'pending' ? (
        <div className="space-y-3 p-5">
          <Skeleton className="h-14 w-3/4 rounded-2xl" />
          <Skeleton className="h-10 w-1/2 rounded-2xl" />
        </div>
      ) : !user ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <Bot className="size-10 text-brand-600" aria-hidden />
          <p className="max-w-xs text-sm text-gray-600">Sign in so the assistant can look up your orders securely.</p>
          <Button asChild variant="secondary">
            <Link href={loginHref(pathname)}>
              <LogIn className="size-4" aria-hidden /> Sign in to chat
            </Link>
          </Button>
        </div>
      ) : (
        <ChatBody firstName={user.name.split(' ')[0] ?? ''} />
      )}
    </section>
  );
}

function ChatBody({ firstName }: { firstName: string }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [input, setInput] = useState('');
  const scroller = useRef<HTMLDivElement>(null);

  const send = useMutation({
    mutationFn: (message: string) => api<AiChatResponse>('/ai/support/chat', { method: 'POST', body: { message, conversationId } }),
    onSuccess: (res) => {
      setConversationId(res.conversationId);
      setMessages((m) => [...m, { id: nextId(), role: 'assistant', text: res.reply, products: res.products, escalated: res.escalationSuggested }]);
    },
    onError: (err) => setMessages((m) => [...m, { id: nextId(), role: 'error', text: chatErrorText(err) }]),
  });

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, send.isPending]);

  const submit = (text: string) => {
    const t = text.trim();
    if (!t || send.isPending) return;
    setMessages((m) => [...m, { id: nextId(), role: 'user', text: t }]);
    setInput('');
    send.mutate(t.slice(0, 2000));
  };

  return (
    <>
      <div ref={scroller} className="min-h-72 flex-1 space-y-3 overflow-y-auto bg-gray-50/60 p-4 sm:max-h-[28rem]" aria-live="polite" aria-busy={send.isPending}>
        <Bubble role="assistant">
          Namaste{firstName ? ` ${firstName}` : ''}! I can check order status, explain returns and refunds, or raise a ticket with our team. How can I help?
        </Bubble>
        {messages.length === 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => submit(s)}
                className="rounded-full border border-brand-200 bg-white px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className="space-y-2">
            <Bubble role={m.role}>{m.text}</Bubble>
            {m.products && m.products.length > 0 && (
              <ul className="ml-10 grid gap-2 sm:grid-cols-2">
                {m.products.slice(0, 4).map((p) => (
                  <li key={p.id}>
                    <Link href={`/p/${p.slug}`} className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white p-2 hover:border-brand-300">
                      <span className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-gray-50">
                        <SmartImage src={p.imageUrl} alt={p.title} fill sizes="48px" className="object-contain" />
                      </span>
                      <span className="min-w-0">
                        <span className="line-clamp-1 text-xs font-semibold text-navy-900">{p.title}</span>
                        <Price pricePaise={p.pricePaise} mrpPaise={p.mrpPaise} className="text-xs" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {m.escalated && (
              <div className="ml-10 flex flex-wrap items-center gap-2 rounded-xl border border-green-200 bg-success-50 px-3 py-2 text-sm text-green-900">
                <TicketCheck className="size-4" aria-hidden /> Our support team has your request.
                <Link href="/support/tickets" className="font-semibold text-brand-700 underline-offset-2 hover:underline">
                  View my tickets
                </Link>
              </div>
            )}
            {m.role === 'error' && (
              <div className="ml-10">
                <Link href="/support/tickets/new" className="text-sm font-semibold text-brand-700 hover:underline">
                  Raise a support ticket →
                </Link>
              </div>
            )}
          </div>
        ))}
        {send.isPending && (
          <div className="flex items-center gap-2 pl-10 text-xs text-gray-500" role="status">
            <span className="flex gap-1" aria-hidden>
              <span className="size-1.5 animate-bounce rounded-full bg-brand-500 [animation-delay:-0.2s]" />
              <span className="size-1.5 animate-bounce rounded-full bg-brand-500 [animation-delay:-0.1s]" />
              <span className="size-1.5 animate-bounce rounded-full bg-brand-500" />
            </span>
            Assistant is typing…
          </div>
        )}
      </div>
      <form
        className="flex items-end gap-2 border-t border-gray-100 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit(input);
        }}
      >
        <label htmlFor="support-chat-input" className="sr-only">
          Message the assistant
        </label>
        <textarea
          id="support-chat-input"
          rows={1}
          maxLength={2000}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit(input);
            }
          }}
          placeholder="Ask about an order, return or refund…"
          className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
        />
        <Button type="submit" variant="secondary" size="icon" aria-label="Send message" disabled={!input.trim() || send.isPending} className="h-11 w-11">
          <Send className="size-4" aria-hidden />
        </Button>
      </form>
    </>
  );
}

function Bubble({ role, children }: { role: ChatMessage['role']; children: React.ReactNode }) {
  const mine = role === 'user';
  return (
    <div className={cn('flex gap-2', mine ? 'justify-end' : 'justify-start')}>
      {!mine && (
        <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-full', role === 'error' ? 'bg-danger-50 text-danger-500' : 'bg-brand-600 text-white')} aria-hidden>
          <Bot className="size-4" />
        </span>
      )}
      <p
        className={cn(
          'max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-line',
          mine && 'rounded-tr-sm bg-brand-600 text-white',
          role === 'assistant' && 'rounded-tl-sm border border-gray-200 bg-white text-navy-900',
          role === 'error' && 'rounded-tl-sm border border-red-200 bg-danger-50 text-red-800',
        )}
      >
        <span className="sr-only">{mine ? 'You: ' : 'Assistant: '}</span>
        {children}
      </p>
    </div>
  );
}
