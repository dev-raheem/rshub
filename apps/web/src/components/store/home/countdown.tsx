'use client';

import { useEffect, useState } from 'react';
import { pad2, timeLeft, type TimeLeft } from '../lib/format';

/** Live countdown to `endsAt` (renders after mount to avoid prerendering a stale time). */
export function Countdown({ endsAt, onDone, className }: { endsAt: string; onDone?: () => void; className?: string }) {
  const [left, setLeft] = useState<TimeLeft | null>(null);
  useEffect(() => {
    const tick = () => {
      const t = timeLeft(endsAt);
      setLeft(t);
      if (t.done) onDone?.();
      return t.done;
    };
    if (tick()) return;
    const id = setInterval(() => {
      if (tick()) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [endsAt, onDone]);

  const parts: [string, number][] = left
    ? [...(left.days > 0 ? ([['Days', left.days]] as [string, number][]) : []), ['Hrs', left.hours], ['Min', left.minutes], ['Sec', left.seconds]]
    : [];
  const label = left ? (left.done ? 'Sale ended' : `Ends in ${left.days ? `${left.days} days ` : ''}${left.hours} hours ${left.minutes} minutes`) : 'Loading timer';

  return (
    <div className={className} role="timer" aria-label={label}>
      <div className="flex items-center gap-1" aria-hidden>
        {left
          ? parts.map(([unit, n], i) => (
              <span key={unit} className="flex items-center gap-1">
                {i > 0 && <span className="font-bold text-white/60">:</span>}
                <span className="flex min-w-10 flex-col items-center rounded-lg bg-white/15 px-1.5 py-1 leading-none">
                  <span className="font-display text-base font-extrabold tabular-nums text-white">{pad2(n)}</span>
                  <span className="mt-0.5 text-[0.55rem] font-semibold tracking-wider text-white/70 uppercase">{unit}</span>
                </span>
              </span>
            ))
          : [0, 1, 2].map((i) => <span key={i} className="h-10 w-10 rounded-lg bg-white/15" />)}
      </div>
    </div>
  );
}
