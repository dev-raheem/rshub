'use client';

import type { AiChatResponse } from '@rshub/shared';
import { ArrowUp, RotateCcw, Sparkles, X } from 'lucide-react';
import { Dialog as D } from 'radix-ui';
import { useEffect, useRef, useState } from 'react';
import { ProductCard } from '@/components/product/product-card';
import { api, ApiError, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { textBlocks } from '../store/lib/format';
import { aiErrorText, CONVERSATION_KEY, isStaleConversation, MAX_STORED_MESSAGES, MESSAGES_KEY, restoreMessages, SUGGESTED_PROMPTS, type ChatMessage } from './chat-logic';

function ssGet(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function ssSet(key: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

let seq = 0;
const newId = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Plain-text rendering of assistant replies: paragraphs and line breaks, never HTML. */
function PlainText({ text }: { text: string }) {
  return (
    <>
      {textBlocks(text).map((lines, i) => (
        <p key={i} className="[&:not(:first-child)]:mt-2">
          {lines.map((l, j) => (
            <span key={j}>
              {j > 0 && <br />}
              {l}
            </span>
          ))}
        </p>
      ))}
    </>
  );
}

/**
 * "Ask RSHUB AI" shopping assistant: a floating launcher and a chat panel backed by
 * POST /ai/shopping/chat. The conversation id lives in sessionStorage so a reload continues it.
 */
export function ShoppingAssistant() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const restored = useRef(false);

  useEffect(() => {
    if (!open || restored.current) return;
    restored.current = true;
    try {
      setMessages(restoreMessages(JSON.parse(ssGet(MESSAGES_KEY) ?? '[]')));
    } catch {
      /* ignore corrupt history */
    }
  }, [open]);

  useEffect(() => {
    if (!restored.current) return;
    ssSet(MESSAGES_KEY, JSON.stringify(messages.filter((m) => m.role !== 'error').slice(-MAX_STORED_MESSAGES)));
  }, [messages]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);

  const send = async (text: string) => {
    const message = text.trim().slice(0, 2000);
    if (!message || busy) return;
    setInput('');
    setMessages((m) => [...m, { id: newId(), role: 'user', text: message }]);
    setBusy(true);
    const call = (conversationId: string | undefined) =>
      api<AiChatResponse>('/ai/shopping/chat', { method: 'POST', body: conversationId ? { message, conversationId } : { message } });
    try {
      let res: AiChatResponse;
      const stored = ssGet(CONVERSATION_KEY) ?? undefined;
      try {
        res = await call(stored);
      } catch (err) {
        if (stored && err instanceof ApiError && isStaleConversation(err.status)) {
          ssSet(CONVERSATION_KEY, null);
          res = await call(undefined);
        } else throw err;
      }
      ssSet(CONVERSATION_KEY, res.conversationId);
      setUnavailable(false);
      setMessages((m) => [...m, { id: newId(), role: 'assistant', text: res.reply, products: res.products ?? [] }]);
    } catch (err) {
      const status = err instanceof ApiError ? err.status : err instanceof TypeError ? 0 : null;
      const code = err instanceof ApiError ? err.code : null;
      if (status === 503 || code === 'INTEGRATION_NOT_CONFIGURED') setUnavailable(true);
      setMessages((m) => [...m, { id: newId(), role: 'error', text: aiErrorText(status, code, errorMessage(err)) }]);
    } finally {
      setBusy(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  const reset = () => {
    ssSet(CONVERSATION_KEY, null);
    setMessages([]);
    setUnavailable(false);
    inputRef.current?.focus();
  };

  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <D.Trigger asChild>
        <button
          type="button"
          className={cn(
            'fixed right-4 bottom-4 z-30 flex h-12 items-center gap-2 rounded-full bg-gradient-to-r from-brand-600 to-brand-700 pr-4 pl-3.5 text-sm font-semibold text-white shadow-pop transition-transform hover:-translate-y-0.5 sm:right-6 sm:bottom-6',
            '[html[data-bottom-bar]_&]:bottom-24 lg:[html[data-bottom-bar]_&]:bottom-6',
            open && 'hidden',
          )}
          aria-label="Ask RSHUB AI, shopping assistant"
        >
          <Sparkles className="size-5 text-accent-300" aria-hidden />
          <span className="hidden sm:inline">Ask RSHUB AI</span>
        </button>
      </D.Trigger>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-navy-950/40 data-[state=open]:animate-fade-in sm:bg-transparent" />
        <D.Content
          className="fixed inset-x-0 bottom-0 z-50 flex h-[88dvh] flex-col overflow-hidden rounded-t-3xl bg-white shadow-pop data-[state=open]:animate-slide-up sm:inset-x-auto sm:right-6 sm:bottom-6 sm:h-[min(640px,calc(100dvh-3rem))] sm:w-[400px] sm:rounded-3xl"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            inputRef.current?.focus();
          }}
        >
          <div className="flex items-center gap-3 bg-navy-900 px-4 py-3.5 text-white">
            <span className="flex size-9 items-center justify-center rounded-xl bg-white/10">
              <Sparkles className="size-5 text-accent-300" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <D.Title className="font-display text-base font-extrabold">RSHUB AI</D.Title>
              <D.Description className="text-xs text-gray-300">Your shopping assistant. Answers use live prices from RSHUB.</D.Description>
            </div>
            {messages.length > 0 && (
              <button type="button" onClick={reset} className="rounded-lg p-2 text-gray-300 hover:bg-white/10 hover:text-white" aria-label="Start a new conversation">
                <RotateCcw className="size-4" />
              </button>
            )}
            <D.Close className="rounded-lg p-2 text-gray-300 hover:bg-white/10 hover:text-white" aria-label="Close assistant">
              <X className="size-5" />
            </D.Close>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto bg-gray-50/70 px-4 py-4" aria-live="polite" aria-busy={busy}>
            {messages.length === 0 && (
              <div className="animate-fade-in">
                <div className="rounded-2xl bg-white p-4 text-sm text-navy-800 shadow-card">
                  <p className="font-semibold text-navy-900">Namaste! What are you shopping for today?</p>
                  <p className="mt-1 text-gray-600">Tell me your budget and needs and I&apos;ll find, compare and explain the best options on RSHUB.</p>
                </div>
                <p className="mt-5 mb-2 text-xs font-semibold tracking-wider text-gray-400 uppercase">Try asking</p>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTED_PROMPTS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => void send(p)}
                      className="rounded-full border border-brand-100 bg-white px-3 py-1.5 text-sm font-medium text-brand-700 transition-colors hover:border-brand-600 hover:bg-brand-50"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m) =>
              m.role === 'user' ? (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-600 px-3.5 py-2 text-sm whitespace-pre-wrap text-white">{m.text}</div>
                </div>
              ) : m.role === 'error' ? (
                <div key={m.id} role="alert" className="rounded-2xl border border-danger-50 bg-danger-50/60 px-3.5 py-2.5 text-sm text-navy-800">
                  {m.text}
                </div>
              ) : (
                <div key={m.id} className="space-y-3">
                  <div className="max-w-[92%] rounded-2xl rounded-bl-md bg-white px-3.5 py-2.5 text-sm leading-relaxed text-navy-800 shadow-card">
                    <PlainText text={m.text} />
                  </div>
                  {m.products && m.products.length > 0 && (
                    <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1" aria-label="Suggested products">
                      {m.products.map((p) => (
                        <div key={p.id} className="w-44 shrink-0 snap-start">
                          <ProductCard product={p} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ),
            )}
            {busy && (
              <div className="flex w-16 items-center justify-center gap-1 rounded-2xl rounded-bl-md bg-white px-3 py-3 shadow-card" role="status" aria-label="RSHUB AI is typing">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="size-1.5 animate-bounce rounded-full bg-brand-400" style={{ animationDelay: `${i * 0.15}s` }} />
                ))}
              </div>
            )}
          </div>

          <form
            className="border-t border-gray-100 bg-white p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
          >
            <div className="flex items-end gap-2 rounded-2xl border border-gray-200 bg-white p-1.5 focus-within:border-brand-600 focus-within:ring-4 focus-within:ring-brand-100">
              <label htmlFor="rshub-ai-input" className="sr-only">
                Message RSHUB AI
              </label>
              <textarea
                id="rshub-ai-input"
                ref={inputRef}
                rows={1}
                maxLength={2000}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void send(input);
                  }
                }}
                placeholder={unavailable ? 'Assistant unavailable right now' : 'Ask about products, budgets, comparisons…'}
                className="max-h-28 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-sm text-navy-900 placeholder:text-gray-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !input.trim()}
                aria-label="Send message"
                className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-500 text-white transition-colors hover:bg-accent-600 disabled:bg-gray-200 disabled:text-gray-400"
              >
                <ArrowUp className="size-5" />
              </button>
            </div>
            <p className="mt-1.5 px-1 text-[0.68rem] text-gray-400">AI can make mistakes. Check prices and details on the product page before buying.</p>
          </form>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
