/** A few minutes with the coach on one idea: it explains, asks, listens, and the light on the map changes with the answers. */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Mic, Send, Square, X } from 'lucide-react';
import type { CoachStep, CoachView, Idea } from '../../../shared/views';
import { api, words } from '../../api/client';
import { IDEA, LinkButton, Wrong, sentence } from '../../components/parts';
import { Button } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useDictation } from '../../voice/useDictation';
import { useGear } from '../../voice/useGear';

export interface CoachAsk {
  topicId: string;
  ideaId?: string;
  mode: 'teach' | 'test';
  /** One that was left open. */
  resume?: string;
}

const HEARD: Partial<Record<NonNullable<CoachStep['verdict']>, { label: string; className: string }>> = {
  right: { label: 'Right', className: 'text-success' },
  partly: { label: 'Partly there', className: 'text-warning' },
  wrong: { label: 'Not yet', className: 'text-warning' },
  unsafe: { label: 'Not safe', className: 'text-danger' },
};
const QUICK = ['I do not know', 'Explain it another way', 'Give me an example'];

export function Coach({ ask, name, next, onView, onClose, onNext }: {
  ask: CoachAsk;
  /** What stands at the top until the coach has said what it is about. */
  name: string;
  next: { idea: string; go: CoachAsk } | null;
  onView: (v: CoachView) => void;
  onClose: () => void;
  onNext: (a: CoachAsk) => void;
}) {
  const [view, setView] = useState<CoachView | null>(null);
  const [draft, setDraft] = useState('');
  /** What was just sent, until the reply is there. */
  const [sent, setSent] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const tell = useRef(onView);
  tell.current = onView;
  const end = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const gear = useGear();
  const add = useCallback((text: string) => setDraft((d) => (d.trim() ? `${d.trim()} ${text}` : text)), []);
  const speech = useDictation(gear, add);
  const { cancel } = speech;

  const got = useCallback((v: CoachView) => {
    setView(v);
    tell.current(v);
  }, []);
  // Twice in a row, as React does while developing, must not begin two talks.
  const begun = useRef<Promise<CoachView> | null>(null);
  const begin = useCallback(() => {
    setProblem(null);
    begun.current ??= ask.resume ? api.get<CoachView>(`/learn/coach/${ask.resume}`) : api.post<CoachView>('/learn/coach', { topicId: ask.topicId, ...(ask.ideaId ? { ideaId: ask.ideaId } : {}), mode: ask.mode });
    let here = true;
    begun.current.then((v) => here && got(v), (e) => {
      begun.current = null;
      if (here) setProblem(words(e));
    });
    return () => void (here = false);
  }, [ask, got]);
  useEffect(() => begin(), [begin]);
  useEffect(() => {
    const el = end.current?.parentElement;
    if (el) el.scrollTop = el.scrollHeight;
  }, [view, sent]);

  const say = async (text: string) => {
    const said = text.trim();
    if (!said || !view || sent !== null) return;
    cancel();
    setSent(said);
    setDraft('');
    setProblem(null);
    try {
      got(await api.post<CoachView>(`/learn/coach/${view.id}`, { at: view.steps.length, said }));
      if (matchMedia('(pointer: fine)').matches) setTimeout(() => field.current?.focus(), 0);
    } catch (e) {
      setProblem(words(e));
      setDraft(said);
    } finally {
      setSent(null);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void say(draft);
  };
  const talking = speech.state !== 'off';
  const steps = view?.steps ?? [];
  const lastRight = view?.done && view.rights >= 2;

  return (
    <section aria-label="Coach" className="flex min-h-0 flex-1 flex-col">
      <header className="border-b border-border bg-primary/40 px-5 pb-3.5 pt-4">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-montserrat text-[18px] font-bold leading-[1.25] tracking-[-0.01em]">{sentence(view?.idea || name)}</h2>
          <button type="button" onClick={onClose} aria-label="Leave the coach" className="-mr-1.5 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-calm hover:bg-white/5 hover:text-white"><X size={18} aria-hidden /></button>
        </div>
        <Growth state={view?.state ?? null} strength={view?.strength ?? null} />
      </header>

      <div className="min-h-[220px] flex-1 space-y-4 overflow-y-auto px-5 py-4 outline-none max-lg:max-h-[52dvh]" aria-live="polite" tabIndex={0} role="log" aria-label="The talk">
        {steps.map((s, i) => (s.by === 'coach' ? <Told key={i} step={s} last={i === steps.length - 1} /> : <Said key={i} text={s.text} verdict={s.verdict} />))}
        {sent !== null && <Said text={sent} verdict={null} />}
        {((!view && !problem) || sent !== null) && (
          <p className="flex items-center gap-2 text-[14px] text-calm"><span className="flex gap-1" aria-hidden>{[0, 1, 2].map((n) => <span key={n} className="h-1.5 w-1.5 animate-pulse rounded-full bg-calm" style={{ animationDelay: `${n * 180}ms` }} />)}</span>{sent === null ? 'Looking at what you have said before' : 'Thinking about your answer'}</p>
        )}
        {view?.done && view.keep && (
          <div className="rounded-[12px] border border-[rgb(var(--edge-amber))] bg-[rgb(var(--tint-amber))]/60 px-4 py-3">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-[rgb(var(--hue-amber))]">Remember this</p>
            <p className="mt-1 text-[15px] font-medium leading-[1.5] text-white">{view.keep}</p>
          </div>
        )}
        <div ref={end} />
      </div>

      <div className="border-t border-white/10 px-5 pb-4 pt-3.5">
        {!view ? (
          problem && <><Wrong>{problem}</Wrong><Button className="mt-3" size="sm" variant="secondary" onClick={() => begin()}>Try again</Button></>
        ) : view.done ? (
          <>
            <p className="text-[14px] text-calm">{lastRight ? 'This idea is stronger on your map now.' : 'It stays on your map to come back to.'}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {next && <Button rightIcon={<ArrowRight size={16} aria-hidden />} onClick={() => onNext(next.go)}><span className="max-w-[24ch] truncate">Next: {next.idea}</span></Button>}
              <LinkButton variant={next ? 'secondary' : 'primary'} to={`/practice?topic=${encodeURIComponent(view.topicId)}`}>Answer a real question on it</LinkButton>
              <Button variant="ghost" onClick={onClose}>Back to the map</Button>
            </div>
          </>
        ) : (
          <form onSubmit={submit}>
            <label htmlFor="coach-reply" className="sr-only">Your answer to the coach</label>
            <textarea
              id="coach-reply" ref={field} value={draft} rows={2} maxLength={2_000} disabled={sent !== null}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) submit(e);
              }}
              placeholder={talking ? 'Speak now' : 'Answer in your own words'}
              className="max-h-[30dvh] w-full resize-none rounded-lg border border-border-strong bg-input-bg px-3.5 py-2.5 text-[16px] leading-[1.5] text-white [field-sizing:content] placeholder:text-calm-faint focus:border-accent focus:outline-none"
            />
            {talking && <p className="mt-1 min-h-[1.5em] text-[14px] text-calm" aria-live="polite">{speech.state === 'opening' ? 'Turning on your microphone' : speech.state === 'ending' ? 'Writing down the last words' : speech.interim || 'Listening'}</p>}
            <Wrong className="mt-1.5">{problem ?? speech.problem}</Wrong>
            <div className="mt-2 flex items-center gap-2">
              {talking
                ? <Button variant="secondary" loading={speech.state === 'ending'} leftIcon={<Square size={14} aria-hidden />} onClick={() => void speech.end()}>I have finished</Button>
                : <Button variant="secondary" disabled={sent !== null} leftIcon={<Mic size={16} aria-hidden />} onClick={() => void speech.start()}>Speak</Button>}
              <Button type="submit" className="ml-auto" disabled={!draft.trim() || talking || sent !== null} rightIcon={<Send size={15} aria-hidden />}>Send</Button>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {QUICK.map((q) => <button key={q} type="button" disabled={sent !== null || talking} onClick={() => void say(q)} className="rounded-full border border-border-strong px-3 py-1.5 text-[13px] text-calm hover:bg-white/5 hover:text-white disabled:opacity-50">{q}</button>)}
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

const Told = ({ step, last }: { step: CoachStep; last: boolean }) => (
  <div className={cn('rounded-[14px] rounded-tl-[4px] border border-border bg-primary/60 px-3.5 py-2.5', !last && 'opacity-80')}>
    <p className="text-[14px] leading-[1.55] text-white">{step.text}</p>
    {step.ask && <p className={cn('mt-2 leading-[1.4]', last ? 'text-[15px] font-semibold text-white' : 'text-[14px] font-medium text-white')}>{step.ask}</p>}
  </div>
);
function Said({ text, verdict }: { text: string; verdict: CoachStep['verdict'] }) {
  const v = verdict && HEARD[verdict];
  return (
    <div className="ml-auto w-fit max-w-[88%]">
      <p className="whitespace-pre-line rounded-[14px] rounded-br-[4px] bg-accent px-3.5 py-2 text-[15px] leading-[1.5] text-accent-on">{text}</p>
      {v && <p className={cn('mt-1 text-right text-[13px] font-medium', v.className)}>{v.label}</p>}
    </div>
  );
}

/** How firmly an idea stands, as three steps. */
export function Growth({ state, strength }: { state: Idea['state'] | null; strength: number | null }) {
  const at = strength ?? 0;
  return (
    <div className="mt-2.5 flex items-center gap-3">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10" role="meter" aria-label="How firmly you have it" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(at * 100)}>
        <div className={cn('h-full rounded-full transition-[width,background-color] duration-700', state === 'solid' ? 'bg-success' : state === 'shaky' ? 'bg-warning' : 'bg-danger')} style={{ width: `${Math.max(4, at * 100)}%` }} />
      </div>
      <span className={cn('w-[62px] text-right text-[13px] font-medium', state ? IDEA[state].className : 'text-calm')}>{state ? IDEA[state].label : 'New'}</span>
    </div>
  );
}
