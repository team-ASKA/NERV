/** What a mark rests on: the student's own words, marked where they decided it, and their voice where it was kept. */
import { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import type { ReportAnswer } from '../../shared/views';
import { request, words } from '../api/client';
import { toWav } from '../voice/wav';
import { cn } from '../lib/cn';
import { Wrong, markColour } from './parts';
import { Button } from './ui';

/** The answer with the passage that decided the mark lit up. */
export function Said({ answer, quote, className }: { answer: string; quote: string; className?: string }) {
  const at = quote ? answer.indexOf(quote) : -1;
  return (
    <p className={cn('whitespace-pre-line break-words text-[14.5px] leading-[1.65] text-white/90', className)}>
      {at < 0 ? answer : (
        <>
          {answer.slice(0, at)}
          <mark className="rounded-[5px] bg-[rgb(var(--tint-amber))] px-1 py-0.5 font-medium text-white ring-1 ring-[rgb(var(--edge-amber))]">
            {quote}
          </mark>
          {answer.slice(at + quote.length)}
        </>
      )}
    </p>
  );
}

const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.round(ms / 1000) % 60).padStart(2, '0')}`;

/** Loads a recording when it is asked for, and not before. */
export function Hear({ path, ms, cut, label }: { path: string; ms: number; cut: boolean; label: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'loading'>('idle');
  const [problem, setProblem] = useState<string | null>(null);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  const load = async () => {
    setState('loading');
    setProblem(null);
    try {
      const file = toWav(new Uint8Array(await (await request('GET', path)).arrayBuffer()));
      if (here.current) setUrl(URL.createObjectURL(file));
    } catch (e) {
      if (here.current) setProblem(words(e));
    } finally {
      if (here.current) setState('idle');
    }
  };
  return (
    <div className="print:hidden">
      {url
        ? <audio src={url} controls autoPlay aria-label={label} className="h-10 w-full max-w-[420px] [color-scheme:dark]" />
        : <Button size="sm" variant="secondary" loading={state === 'loading'} leftIcon={<Volume2 size={15} aria-hidden />} onClick={() => void load()}>{label}, {clock(ms)}</Button>}
      {cut && <p className="mt-1 text-[13px] text-calm">Only the first minutes were kept.</p>}
      <Wrong className="mt-1">{problem}</Wrong>
    </div>
  );
}

const score = (mark: number | null) => (mark === null ? 'Not marked' : `${mark} of 4`);

/** The same question twice: the first time and now. */
export function Before({ a, teacher }: { a: ReportAnswer; teacher: boolean }) {
  const b = a.before!;
  const up = a.mark !== null && b.mark !== null ? a.mark - b.mark : null;
  const now = a.unsafe ? 'Still unsafe.' : b.unsafe ? 'It was unsafe the first time, and is not any more.' : up === null ? null : up > 0 ? `${up} ${up === 1 ? 'mark' : 'marks'} better.` : up < 0 ? `${-up} ${up === -1 ? 'mark' : 'marks'} lower than before.` : 'The same mark as before.';
  return (
    <div>
      {now && <p className={cn('mb-3 font-semibold', a.unsafe || (up ?? 0) < 0 ? 'text-warning' : (up ?? 0) > 0 ? 'text-success' : 'text-white')}>{now}</p>}
      <div className="grid gap-5 sm:grid-cols-2 sm:gap-7">
        {([['The first time', b.mark, b.answer, b.quote], ['This time', a.mark, a.answer, a.quote]] as const).map(([title, mark, answer, quote], i) => (
          <div key={title} className={cn(i === 1 && 'sm:border-l sm:border-white/15 sm:pl-7')}>
            <h3 className="flex items-baseline justify-between gap-3 text-[13px] font-semibold text-calm">{title}<span className={cn('tnum text-[14px]', markColour(mark))}>{score(mark)}</span></h3>
            <Said answer={answer} quote={quote} className="mt-1" />
          </div>
        ))}
      </div>
      {!teacher && up !== null && up <= 0 && a.better && <p className="mt-3 text-[14px] text-calm">Read the better answer below aloud, twice, then practise the topic.</p>}
    </div>
  );
}
