/** The panel and the candidate, each in an equal, square video tile. */
import { useEffect } from 'react';
import { UserRound, Video, VideoOff } from 'lucide-react';
import { PANEL, type Panelist } from '../../../shared/panel';
import type { Moment } from '../../avatar/face';
import type { Faces } from '../../avatar/useFaces';
import { cn } from '../../lib/cn';
import { Interviewer } from './Interviewer';
import type { Camera } from './useCamera';

/** Stable seats keep the panel in the same order on every question. */
const SEATS: readonly Panelist[] = ['captain', 'hr', 'chief'];

export function Table({ people, faces, moment: { floor, by, mood, talking, purpose }, camera, status }: {
  people: readonly Panelist[];
  faces: Faces;
  moment: Moment;
  camera: Camera;
  status: string;
}) {
  const speaking = floor === 'them';
  const { show } = faces;
  useEffect(() => show({ floor, by, mood, talking, purpose }), [show, floor, by, mood, talking, purpose]);
  const seats = SEATS.filter((s) => people.includes(s));

  return (
    <ul className="mx-auto grid w-full grid-cols-2 gap-2.5 lg:max-w-[72dvh]" aria-label="Interview panel and your camera">
      {seats.map((s) => {
        const on = speaking && s === by;
        return (
          <li key={s} className={cn(
            'relative aspect-square min-w-0 overflow-hidden rounded-[18px] bg-surface-raised shadow-xl ring-1 ring-inset ring-white/10 transition-[box-shadow,transform] duration-300',
            on && 'ring-2 ring-info shadow-[0_0_28px_rgb(56_189_248_/_0.22)]',
          )}>
            <Interviewer who={s} alive={faces.alive.has(s)} seat={faces.seat} className="absolute inset-0 h-full w-full" />
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/80 via-black/35 to-transparent" />
            <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 px-3 pt-3 sm:px-4 sm:pt-4">
              <p className="min-w-0 rounded-xl bg-black/35 px-2.5 py-1.5 backdrop-blur-md">
                <span className="block truncate text-[13px] font-semibold leading-tight text-white sm:text-[15px]">{PANEL[s].name}</span>
                <span className="mt-0.5 block truncate text-[11px] leading-tight text-white/75 sm:text-[12px]">{PANEL[s].role}</span>
              </p>
              {on && <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/50 backdrop-blur-md"><span className="h-2 w-2 animate-pulse rounded-full bg-info" /></span>}
            </div>
          </li>
        );
      })}

      <li className={cn(
        'relative aspect-square min-w-0 overflow-hidden rounded-[18px] bg-[#131722] shadow-xl ring-1 ring-inset ring-white/10 transition-[box-shadow,transform] duration-300',
        floor === 'you' && 'ring-2 ring-info shadow-[0_0_28px_rgb(56_189_248_/_0.22)]',
      )}>
        {camera.on ? (
          <video ref={camera.view} autoPlay muted playsInline aria-label="Your camera, seen only by you" className="absolute inset-0 h-full w-full -scale-x-100 bg-black object-cover" />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[radial-gradient(ellipse_at_50%_38%,rgba(72,91,144,.35),transparent_52%),linear-gradient(145deg,#20283a,#10131b_70%)]">
            <span className="flex h-16 w-16 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white/80 shadow-lg sm:h-[76px] sm:w-[76px]">
              <UserRound size={34} strokeWidth={1.35} aria-hidden />
            </span>
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-white/65"><VideoOff size={13} aria-hidden />Camera off</span>
          </div>
        )}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/75 via-black/25 to-transparent" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 px-3 pt-3 sm:px-4 sm:pt-4">
          <p className="rounded-xl bg-black/35 px-2.5 py-1.5 backdrop-blur-md">
            <span className="block text-[13px] font-semibold leading-tight text-white sm:text-[15px]">You</span>
            <span className="mt-0.5 block text-[11px] leading-tight text-white/75 sm:text-[12px]">Candidate</span>
          </p>
          <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/45 text-white/85 backdrop-blur-md" aria-hidden="true">
            {camera.on ? <Video size={15} aria-hidden /> : <VideoOff size={15} aria-hidden />}
          </span>
        </div>
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 px-3 pb-3 sm:px-4 sm:pb-4">
          <span className={cn('h-2 w-2 shrink-0 rounded-full', floor === 'you' ? 'animate-pulse bg-success' : 'bg-white/60')} aria-hidden />
          <span className="truncate text-[12px] font-semibold text-white sm:text-[13px]" aria-hidden="true">{status}</span>
        </div>
      </li>
    </ul>
  );
}
