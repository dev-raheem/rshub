'use client';

import { Share2 } from 'lucide-react';
import { toast } from 'sonner';

/** Web Share API with a copy-link fallback. */
export function ShareButton({ title, className }: { title: string; className?: string }) {
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy the link');
    }
  };
  return (
    <button type="button" onClick={() => void share()} aria-label="Share this product" className={className}>
      <Share2 className="size-5" aria-hidden />
    </button>
  );
}
