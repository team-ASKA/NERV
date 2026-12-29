/** The people who hold the interview, each with a face, a name, a role and a voice. */
import { useEffect } from 'react';
import { PANEL, type Panelist } from '../../../shared/panel';
import type { Moment } from '../../avatar/face';
import type { Faces } from '../../avatar/useFaces';
import { cn } from '../../lib/cn';
import { Interviewer } from './Interviewer';

/** Aria in the middle. */
const SEATS: readonly Panelist[] = ['captain', 'hr', 'chief'];

export function Table({ people, faces, moment: { floor, by, mood } }: { people: readonly Panelist[]; faces: Faces; moment: Moment }) {
  const speaking = floor === 'them';
  const { show } = faces;
  useEffect(() => show({ floor, by, mood }), [show, floor, by, mood]);
  const seats = SEATS.filter((s) => people.includes(s));
  const alone = seats.length < 2;
  return (
    <ul className="flex aspect-[4/3] w-full gap-1.5 sm:aspect-[16/9] sm:gap-2" aria-label="Who is interviewing you">
      {seats.map((s) => {
        const on = speaking && s === by;
        return (
          <li key={s} className={cn('relative min-w-0 flex-1 overflow-hidden rounded-[14px] bg-surface-raised transition-opacity duration-300', !alone && speaking && !on && 'opacity-60')}>
            <Interviewer who={s} alive={faces.alive.has(s)} seat={faces.seat} className="absolute inset-0 h-full w-full" />
            {!alone && <div aria-hidden className={cn('pointer-events-none absolute inset-0 rounded-[14px] border-2 transition-colors duration-200', on ? 'border-white' : s === by ? 'border-white/40' : 'border-transparent')} />}
            <p className={cn('absolute inset-x-0 top-0 bg-gradient-to-b from-black/80 to-transparent px-2.5 pb-6 pt-2 sm:px-3.5 sm:pt-3', alone && s === 'hr' && 'sr-only')}>
              <span className="block truncate text-[13px] font-semibold text-white sm:text-[15px]">{PANEL[s].name}</span>
              <span className="block truncate text-[12px] text-white/75 sm:text-[13px]">{PANEL[s].role}</span>
            </p>
          </li>
        );
      })}
    </ul>
  );
}
