/** One person at the table: their photograph, and over it their living face where the device can draw it. */
import { useCallback } from 'react';
import type { Panelist } from '../../../shared/panel';
import { photoOf } from '../../avatar/face';
import { cn } from '../../lib/cn';

export function Interviewer({ who, alive, seat, className }: { who: Panelist; alive: boolean; seat: (who: Panelist, at: HTMLElement | null) => void; className?: string }) {
  const place = useCallback((at: HTMLDivElement | null) => seat(who, at), [seat, who]);
  return (
    <div className={cn('office relative overflow-hidden', className)} aria-hidden="true">
      <img src={photoOf(who)} alt="" className={cn('absolute inset-0 h-full w-full object-cover object-[50%_30%] transition-opacity duration-500', alive && 'opacity-0')} />
      {/* The drawing goes in here by itself. React keeps out of it. */}
      <div ref={place} className={cn('absolute inset-0 transition-opacity duration-500', !alive && 'opacity-0')} />
    </div>
  );
}
