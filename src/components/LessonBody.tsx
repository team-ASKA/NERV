import type { LessonContent } from '../../shared/lessons';
import { cn } from '../lib/cn';

/** A lesson as the student reads it. Also shown to whoever is writing it. */
export function LessonBody({ lesson: l, className }: { lesson: Omit<LessonContent, 'links'>; className?: string }) {
  return (
    <div className={cn('max-w-[66ch] text-[16px] leading-[1.65] text-white/90', className)}>
      <p className="text-[18px] leading-[1.6] text-white">{l.idea}</p>
      <h2 className="mt-7 text-[15px] font-semibold text-white">Remember</h2>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 marker:text-calm-faint">{l.points.map((p) => <li key={p}>{p}</li>)}</ul>
      {l.example && <><h2 className="mt-7 text-[15px] font-semibold text-white">Say it like this</h2><p className="mt-2 border-l-2 border-white/30 pl-4">{l.example}</p></>}
      {l.trap && <><h2 className="mt-7 text-[15px] font-semibold text-white">What people get wrong</h2><p className="mt-2">{l.trap}</p></>}
      {l.body && <><h2 className="mt-7 text-[15px] font-semibold text-white">More about it</h2>{l.body.split(/\n{2,}/).map((p, i) => <p key={i} className="mt-3 whitespace-pre-line">{p}</p>)}</>}
    </div>
  );
}
