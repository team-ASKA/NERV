/** How the student comes across, live, and what the interviewer makes of it. */
import { useState } from 'react';
import { SIGNS } from '../../shared/mood';
import { PANEL } from '../../shared/panel';
import type { RoomView } from '../voice/room';
import { cn } from '../lib/cn';
import { MOOD_WORD, reaction } from './words';

const KEY = 'nerv-moods-shown';
function wasHidden(): boolean {
  try {
    return localStorage.getItem(KEY) === 'no';
  } catch {
    return false;
  }
}

export function Readout({ view: v, className }: { view: RoomView; className?: string }) {
  const [hidden, setHidden] = useState(wasHidden);
  const show = (yes: boolean) => {
    setHidden(!yes);
    try {
      localStorage.setItem(KEY, yes ? 'yes' : 'no');
    } catch {
      // Not remembered, then.
    }
  };
  const m = v.mood;
  const now = m && v.answered ? reaction(m.kind, v.purpose, PANEL[v.by].name) : null;
  return (
    <section aria-label="How you come across" className={cn('border-t border-white/10 pt-3', className)}>
      <div className="flex items-baseline justify-between gap-4 text-[13px] text-calm">
        <h2 className="text-calm">How you come across</h2>
        <button type="button" onClick={() => show(hidden)} aria-expanded={!hidden} className="rounded underline-offset-4 hover:text-white hover:underline">{hidden ? 'Show' : 'Hide'}</button>
      </div>
      {!hidden && (
        <div className="mt-1.5 grid items-center gap-x-6 gap-y-3 sm:grid-cols-2">
          <div className="min-h-[3.4rem]">
            <p className="text-[19px] font-semibold leading-[1.3] text-white">{m ? MOOD_WORD[m.kind] : 'Not known yet'}</p>
            <p className="mt-0.5 text-[13px] leading-[1.45] text-calm">
              {now ?? (m ? m.why.map((s) => SIGNS[s]).join(', ').replace(/^./, (c) => c.toUpperCase()) || 'Much as you usually are' : 'It shows here as you speak.')}
            </p>
          </div>
          <div className="space-y-2">
            <Gauge label="Energy" value={m?.energy ?? 0} />
            <Gauge label="Sureness" value={m?.sureness ?? 0} />
            <Gauge label="Calm" value={m?.calm ?? 0} />
          </div>
        </div>
      )}
    </section>
  );
}

/** The mark in the middle is how they usually are. To the right is more, to the left is less. */
function Gauge({ label, value }: { label: string; value: number }) {
  const at = 50 + value * 50;
  const words = `${Math.abs(value) > 0.6 ? 'much ' : ''}${value > 0.2 ? 'more than usual' : value < -0.2 ? 'less than usual' : 'as usual'}`;
  return (
    <div className="flex items-center gap-3">
      <span className="w-[60px] shrink-0 text-[13px] text-calm">{label}</span>
      <div className="relative h-1.5 flex-1 rounded-full bg-white/10" role="meter" aria-label={label} aria-valuemin={-100} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-valuetext={words}>
        <div className="absolute inset-y-0 rounded-full bg-white transition-[left,right] duration-500" style={{ left: `${Math.min(50, at)}%`, right: `${Math.min(50, 100 - at)}%` }} />
        <div className="absolute -inset-y-1 left-1/2 w-px bg-white/60" aria-hidden />
      </div>
    </div>
  );
}
