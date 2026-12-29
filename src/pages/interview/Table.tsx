/**
 * The people who hold the interview. Aria is on film. The others have a name,
 * a role and a voice: there is no picture of them, so none is pretended.
 */
import { PANEL, type Panelist } from '../../../shared/panel';
import { cn } from '../../lib/cn';
import { Interviewer } from './Interviewer';

/** Aria in the middle, where the film faces the student. */
const SEATS: readonly Panelist[] = ['captain', 'hr', 'chief'];

export function Table({ people, by, speaking }: { people: readonly Panelist[]; by: Panelist; speaking: boolean }) {
  const seats = SEATS.filter((s) => people.includes(s));
  const alone = seats.length < 2;
  return (
    <ul className="flex aspect-[4/3] w-full gap-1.5 sm:aspect-[16/9] sm:gap-2" aria-label="Who is interviewing you">
      {seats.map((s) => {
        const on = speaking && s === by;
        return (
          <li key={s} className={cn('relative min-w-0 flex-1 overflow-hidden rounded-[14px] bg-surface-raised transition-opacity duration-300', !alone && speaking && !on && 'opacity-60')}>
            {s === 'hr' ? <Interviewer speaking={on} className="absolute inset-0 h-full w-full" /> : <Seat of={s} on={on} />}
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

function Seat({ of, on }: { of: Panelist; on: boolean }) {
  const letters = PANEL[of].name.split(' ').map((w) => w[0]).join('');
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4" aria-hidden="true">
      <span className="flex h-[64px] w-[64px] items-center justify-center rounded-full border border-white/20 bg-white/[0.06] font-montserrat text-[22px] font-bold text-white/90 sm:h-[92px] sm:w-[92px] sm:text-[30px]">{letters}</span>
      <span className="flex h-5 items-center gap-1">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className={cn('w-1 rounded-full', on ? 'speaking bg-white' : 'h-1 bg-white/25')} style={on ? { animationDelay: `${i * -0.17}s` } : undefined} />
        ))}
      </span>
    </div>
  );
}
