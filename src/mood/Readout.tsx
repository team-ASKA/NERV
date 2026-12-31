/** How the student comes across, shown minimally below the panel transcription. */
import { SIGNS } from '../../shared/mood';
import { PANEL } from '../../shared/panel';
import type { RoomView } from '../voice/room';
import { cn } from '../lib/cn';
import { MOOD_WORD, reaction } from './words';

export function Readout({ view: v, className }: { view: RoomView; className?: string }) {
  const m = v.mood;
  const now = m && v.answered ? reaction(m.kind, v.purpose, PANEL[v.by].name) : null;
  const detail = now ?? (m ? m.why.map((s) => SIGNS[s]).join(', ').replace(/^./, (c) => c.toUpperCase()) : '');

  return (
    <section aria-label="How you come across" className={cn('space-y-2.5', className)}>
      <p className="flex min-h-[1.25rem] items-baseline gap-2 truncate text-[13px] leading-snug">
        <span className={cn('shrink-0 font-medium', m ? 'text-white' : 'text-calm-faint')}>
          {m ? MOOD_WORD[m.kind] : 'Tone appears as you speak'}
        </span>
        {detail && <span className="truncate text-[12px] text-calm-faint">{detail}</span>}
      </p>
      <div className="grid grid-cols-3 gap-4 sm:gap-5">
        <Gauge label="Energy" value={m?.energy ?? 0} />
        <Gauge label="Sureness" value={m?.sureness ?? 0} />
        <Gauge label="Calm" value={m?.calm ?? 0} />
      </div>
    </section>
  );
}

/** The mark in the middle is how they usually are. To the right is more, to the left is less. */
function Gauge({ label, value }: { label: string; value: number }) {
  const at = 50 + value * 50;
  const words = `${Math.abs(value) > 0.6 ? 'much ' : ''}${value > 0.2 ? 'more than usual' : value < -0.2 ? 'less than usual' : 'as usual'}`;
  return (
    <div className="space-y-1.5">
      <span className="block text-[11px] leading-none text-calm-faint">{label}</span>
      <div className="relative h-[2px] w-full rounded-full bg-white/10" role="meter" aria-label={label} aria-valuemin={-100} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-valuetext={words}>
        <div className="absolute inset-y-0 rounded-full bg-white/75 transition-[left,right] duration-500" style={{ left: `${Math.min(50, at)}%`, right: `${Math.min(50, 100 - at)}%` }} />
        <div className="absolute -inset-y-[2px] left-1/2 w-px bg-white/30" aria-hidden />
      </div>
    </div>
  );
}
