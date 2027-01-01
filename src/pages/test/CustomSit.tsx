/** Student sitting or reviewing a teacher-conducted custom test. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { ArrowLeft, ArrowRight, Award, Check, Clock, Flag, LayoutGrid, Maximize2, Minimize2, RotateCcw, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import type { StudentCustomTestSession } from '../../../shared/views';
import { api, words } from '../../api/client';
import { useAction } from '../../api/useApi';
import { MathText, QuestionMedia } from '../../components/MathText';
import { Loading, PageTitle, Problem, Wrong, day } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { ArtIcon, Pill, RadialRing } from '../../components/visual';
import { Button, Modal, useConfirm } from '../../components/ui';
import { cn } from '../../lib/cn';
import { usePageTitle } from '../../lib/usePageTitle';
import { clock } from './keeper';
import { useFairPlay } from './useFairPlay';

const LETTER = ['A', 'B', 'C', 'D'] as const;

export default function CustomSit() {
  const { id = '' } = useParams();
  const [state, setState] = useState<{ id: string; s: StudentCustomTestSession; ahead: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async () => {
    setProblem(null);
    try {
      const s = await api.post<StudentCustomTestSession>(`/custom-tests/${id}/start`, {});
      setState({ id, s, ahead: Date.parse(s.now) - Date.now() });
    } catch (err) {
      // Closed tests with an existing attempt can still be viewed via /result.
      try {
        const s = await api.get<StudentCustomTestSession>(`/custom-tests/${id}/result`);
        setState({ id, s, ahead: Date.parse(s.now) - Date.now() });
      } catch {
        setProblem(words(err));
      }
    }
  }, [id]);

  useEffect(() => void load(), [load]);

  const mine = state?.id === id ? state : null;
  if (!mine) return <Shell title="Test">{problem ? <Problem message={problem} onRetry={() => void load()} /> : <Loading />}</Shell>;
  if (mine.s.attempt.finishedAt) return <Finished session={mine.s} />;
  return <Running key={mine.s.attempt.id} session={mine.s} ahead={mine.ahead} onFinished={(next) => setState({ id, s: next, ahead: Date.parse(next.now) - Date.now() })} />;
}

function Running({ session, ahead, onFinished }: { session: StudentCustomTestSession; ahead: number; onFinished: (s: StudentCustomTestSession) => void }) {
  usePageTitle(session.test.title);
  const [answers, setAnswers] = useState<Array<number | null>>(() => session.questions.map((q) => q.given));
  const [marked, setMarked] = useState<ReadonlySet<number>>(new Set());
  const [n, setN] = useState(() => Math.max(0, session.questions.findIndex((q) => q.given === null)));
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [all, setAll] = useState(false);
  const [left, setLeft] = useState(() => Math.max(0, (Date.parse(session.attempt.endsAt) - Date.now() - ahead) / 1000));
  const fairPlay = useFairPlay(true);
  const ask = useConfirm();
  const hand = useAction();
  const latest = useRef(answers);
  latest.current = answers;
  const ended = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persist = useCallback(async (next: Array<number | null>) => {
    setSaveState('saving');
    try {
      const r = await api.put<{ saved: true; over: boolean }>(`/custom-tests/${session.test.id}/answers`, { answers: next, fairPlay: fairPlay.ref.current });
      setSaveState('saved');
      if (r.over) {
        const res = await api.get<StudentCustomTestSession>(`/custom-tests/${session.test.id}/result`);
        onFinished(res);
      }
    } catch {
      setSaveState('error');
    }
  }, [session.test.id, onFinished, fairPlay.ref]);

  const finish = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const res = await api.post<StudentCustomTestSession>(`/custom-tests/${session.test.id}/submit`, { answers: latest.current, fairPlay: fairPlay.ref.current });
    onFinished(res);
  }, [session.test.id, onFinished, fairPlay.ref]);

  const { run } = hand;
  useEffect(() => {
    const t = setInterval(() => {
      const s = Math.max(0, (Date.parse(session.attempt.endsAt) - Date.now() - ahead) / 1000);
      setLeft(s);
      if (s <= 0 && !ended.current) {
        ended.current = true;
        void run(finish);
      }
    }, 500);
    return () => {
      clearInterval(t);
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [session.attempt.endsAt, ahead, finish, run]);

  const choose = (choice: number | null) => {
    if (left <= 0) return;
    const next = answers.slice();
    next[n] = choice;
    setAnswers(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void persist(next), 350);
  };

  const flag = () => setMarked((prev) => {
    const next = new Set(prev);
    if (!next.delete(n)) next.add(n);
    return next;
  });

  const q = session.questions[n]!;
  const done = answers.filter((x) => x !== null).length;
  const blank = answers.length - done;
  const pct = answers.length > 0 ? Math.round((done / answers.length) * 100) : 0;
  const isFlagged = marked.has(n);

  const submit = async () => {
    const sure = await ask({
      title: 'Submit test?',
      body: `${done} answered, ${blank} blank${marked.size ? `, ${marked.size} flagged` : ''}. ${clock(left)} left.`,
      action: 'Submit now',
      cancel: 'Keep working',
    });
    if (sure) await run(finish);
  };

  const palette = (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-1.5">
        <div className="rounded-[10px] border border-[rgb(var(--edge-violet))] bg-[rgb(var(--tint-violet))]/70 px-2.5 py-2 text-center">
          <span className="tnum block font-montserrat text-[16px] font-bold leading-none text-[rgb(var(--hue-violet))]">{done}</span>
          <span className="mt-1 block text-[11px] font-medium text-calm">Answered</span>
        </div>
        <div className="rounded-[10px] border border-[rgb(var(--edge-amber))] bg-[rgb(var(--tint-amber))]/70 px-2.5 py-2 text-center">
          <span className="tnum block font-montserrat text-[16px] font-bold leading-none text-[rgb(var(--hue-amber))]">{marked.size}</span>
          <span className="mt-1 block text-[11px] font-medium text-calm">Flagged</span>
        </div>
        <div className="rounded-[10px] border border-border bg-primary/60 px-2.5 py-2 text-center">
          <span className="tnum block font-montserrat text-[16px] font-bold leading-none text-white">{blank}</span>
          <span className="mt-1 block text-[11px] font-medium text-calm">Left</span>
        </div>
      </div>

      <div className="grid grid-cols-5 gap-1.5">
        {session.questions.map((item) => {
          const answered = answers[item.n] !== null;
          const current = item.n === n;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => { setN(item.n); setAll(false); }}
              className={cn(
                'tnum relative flex h-9 items-center justify-center rounded-[9px] border text-[13px] font-semibold transition-all',
                answered
                  ? 'border-accent bg-accent text-accent-on shadow-sm'
                  : current
                    ? 'border-accent bg-[rgb(var(--tint-violet))] text-[rgb(var(--hue-violet))]'
                    : 'border-border bg-primary/55 text-calm hover:border-border-strong hover:bg-primary hover:text-white',
                current && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
              )}
            >
              {item.n + 1}
              {marked.has(item.n) && (
                <span aria-hidden className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#F59E0B] ring-2 ring-surface" />
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 border-t border-border pt-3 text-[11.5px] text-calm">
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-[4px] bg-accent" aria-hidden />Answered</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-[4px] border border-border-strong bg-primary/60" aria-hidden />Unanswered</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-[4px] border border-accent bg-[rgb(var(--tint-violet))] ring-1 ring-accent" aria-hidden />Current</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" aria-hidden />Flagged</span>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-primary pb-28 lg:pb-12">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1120px] items-center gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <ArtIcon kind="bank" size="xs" />
            <p className="min-w-0 truncate font-montserrat text-[15px] font-bold tracking-[-0.01em] text-white">{session.test.title}</p>
            <span className="tnum hidden shrink-0 rounded-full border border-border bg-primary px-2.5 py-0.5 text-[12px] font-medium text-calm sm:inline-flex">
              {done}/{answers.length} answered
            </span>
          </div>
          <span
            className={cn(
              'tnum inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[14.5px] font-bold tracking-tight transition-colors',
              left < 60
                ? 'border-[rgb(var(--edge-rose))] bg-[rgb(var(--tint-rose))] text-[rgb(var(--hue-rose))]'
                : left < 300
                  ? 'border-[rgb(var(--edge-amber))] bg-[rgb(var(--tint-amber))] text-[rgb(var(--hue-amber))]'
                  : 'border-border bg-primary text-white',
            )}
            role="timer"
          >
            <Clock size={14} aria-hidden />
            {clock(left)}
          </span>
          {fairPlay.counts.tabSwitches > 0 && (
            <span className="tnum hidden shrink-0 items-center gap-1 rounded-full border border-[rgb(var(--edge-amber))] bg-[rgb(var(--tint-amber))] px-2.5 py-1 text-[11.5px] font-semibold text-[rgb(var(--hue-amber))] md:inline-flex">
              <ShieldAlert size={12} aria-hidden />
              {fairPlay.counts.tabSwitches} switch{fairPlay.counts.tabSwitches === 1 ? '' : 'es'}
            </span>
          )}
          <button
            type="button"
            onClick={fairPlay.toggleFullscreen}
            title={fairPlay.isFullscreen ? 'Exit fullscreen' : 'Fullscreen mode'}
            aria-label={fairPlay.isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-primary text-calm hover:text-white sm:inline-flex"
          >
            {fairPlay.isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
          <Button size="sm" loading={hand.busy} onClick={() => void submit()}>Submit</Button>
        </div>
        <div className="h-[2.5px] w-full bg-border/60" aria-hidden="true">
          <div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${pct}%` }} />
        </div>
      </header>

      <div className="mx-auto grid max-w-[1120px] gap-6 px-4 pt-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_316px] lg:items-start">
        <main id="main" tabIndex={-1} className="min-w-0 outline-none">
          <div className="rounded-[18px] border border-border bg-surface p-5 shadow-[var(--lift)] sm:p-7">
            <div className="flex flex-wrap items-center gap-2 border-b border-border pb-4">
              <span className="tnum inline-flex items-center rounded-full border border-[rgb(var(--edge-violet))] bg-[rgb(var(--tint-violet))] px-2.5 py-0.5 text-[12px] font-semibold text-[rgb(var(--hue-violet))]">
                Question {n + 1} of {session.questions.length}
              </span>
              {q.subject && <Pill tone="blue">{q.subject}</Pill>}
              {session.test.wrong > 0 && <Pill tone="slate">-{session.test.wrong} wrong</Pill>}
              <div className="ml-auto flex items-center gap-2">
                <span className={cn('inline-flex items-center gap-1.5 text-[12px] font-medium', saveState === 'error' ? 'text-[rgb(var(--hue-amber))]' : 'text-calm-faint')}>
                  <span className={cn('h-1.5 w-1.5 rounded-full', saveState === 'error' ? 'bg-[#F59E0B]' : saveState === 'saving' ? 'animate-pulse bg-accent' : 'bg-[#10B981]')} aria-hidden />
                  {saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Retry on next click' : 'Saved'}
                </span>
                <button
                  type="button"
                  aria-pressed={isFlagged}
                  onClick={flag}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors',
                    isFlagged
                      ? 'border-[rgb(var(--edge-amber))] bg-[rgb(var(--tint-amber))] text-[rgb(var(--hue-amber))]'
                      : 'border-border bg-primary/60 text-calm hover:border-border-strong hover:text-white',
                  )}
                >
                  <Flag size={12} aria-hidden className={isFlagged ? 'fill-current' : ''} />
                  {isFlagged ? 'Flagged' : 'Flag'}
                </button>
              </div>
            </div>

            <p className="mt-5 max-w-[64ch] whitespace-pre-line break-words text-[18px] font-medium leading-[1.6] text-white sm:text-[19px]"><MathText text={q.text} /></p>
            <QuestionMedia imageUrl={q.imageUrl} />

            <fieldset className="mt-6 grid gap-2.5">
              <legend className="sr-only">Options for question {n + 1}</legend>
              {q.options.map((opt, idx) => {
                const picked = answers[n] === idx;
                return (
                  <label
                    key={idx}
                    className={cn(
                      'group flex cursor-pointer items-start gap-3.5 rounded-[13px] border px-4 py-3.5 text-[15.5px] leading-[1.55] transition-all duration-150',
                      picked
                        ? 'border-accent bg-[rgb(var(--tint-violet))] text-white ring-1 ring-accent/25 shadow-sm'
                        : 'border-border bg-primary/45 text-white/90 hover:border-border-strong hover:bg-primary/80',
                    )}
                  >
                    <input type="radio" name={`q-${n}`} className="sr-only" checked={picked} onChange={() => choose(idx)} />
                    <span
                      aria-hidden
                      className={cn(
                        'mt-px flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border font-montserrat text-[13px] font-bold transition-colors',
                        picked
                          ? 'border-accent bg-accent text-accent-on shadow-sm'
                          : 'border-border-strong bg-surface text-calm group-hover:border-accent/50 group-hover:text-white',
                      )}
                    >
                      {LETTER[idx]}
                    </span>
                    <span className="min-w-0 flex-1 break-words pt-0.5"><MathText text={opt} /></span>
                    {picked && (
                      <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-accent-on">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                  </label>
                );
              })}
            </fieldset>

            <Wrong className="mt-4">{hand.problem}</Wrong>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <div>
                {answers[n] !== null ? (
                  <Button size="sm" variant="ghost" leftIcon={<RotateCcw size={13} aria-hidden />} onClick={() => choose(null)}>Clear answer</Button>
                ) : (
                  <span className="text-[12.5px] text-calm-faint">Pick one option or skip for now</span>
                )}
              </div>
              <div className="hidden items-center gap-2 lg:flex">
                <Button variant="secondary" disabled={n === 0} leftIcon={<ArrowLeft size={16} />} onClick={() => setN((x) => Math.max(0, x - 1))}>Back</Button>
                {n < session.questions.length - 1 ? (
                  <Button rightIcon={<ArrowRight size={16} />} onClick={() => setN((x) => Math.min(session.questions.length - 1, x + 1))}>Next</Button>
                ) : (
                  <Button loading={hand.busy} onClick={() => void submit()}>Submit</Button>
                )}
              </div>
            </div>
          </div>

          <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-2 border-t border-border bg-surface/95 px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 backdrop-blur-md lg:hidden">
            <Button variant="secondary" disabled={n === 0} leftIcon={<ArrowLeft size={16} />} onClick={() => setN((x) => Math.max(0, x - 1))}>Back</Button>
            <Button variant="secondary" leftIcon={<LayoutGrid size={16} />} onClick={() => setAll(true)}>{done}/{answers.length}</Button>
            {n < session.questions.length - 1 ? (
              <Button className="ml-auto" rightIcon={<ArrowRight size={16} />} onClick={() => setN((x) => Math.min(session.questions.length - 1, x + 1))}>Next</Button>
            ) : (
              <Button className="ml-auto" loading={hand.busy} onClick={() => void submit()}>Submit</Button>
            )}
          </div>
        </main>
        <aside className="hidden lg:block" aria-label="Question grid">
          <div className="sticky top-[88px] rounded-[18px] border border-border bg-surface p-4 shadow-[var(--lift)]">{palette}</div>
        </aside>
      </div>
      <Modal open={all} onClose={() => setAll(false)} title="All questions">{palette}</Modal>
    </div>
  );
}

function Finished({ session }: { session: StudentCustomTestSession }) {
  const { attempt, test, questions, standing } = session;
  const pct = attempt.percent ?? 0;
  const fp = attempt.fairPlay;
  const fpFlags = (fp?.tabSwitches ?? 0) + (fp?.fullscreenExits ?? 0);
  return (
    <Shell width="read" title={`Result: ${test.title}`}>
      <PageTitle back={{ to: '/test', label: 'Written tests' }} note={`Submitted ${day(attempt.finishedAt)} · By ${test.author}`}>
        {test.title}
      </PageTitle>

      <div className="mt-6 rounded-[18px] border border-border bg-surface p-6 shadow-[var(--lift)]">
        <div className="flex flex-wrap items-center gap-6">
          <RadialRing value={pct} max={100} size={86} stroke={8} tone={pct >= 70 ? 'emerald' : pct >= 45 ? 'blue' : 'amber'} center={<span className="text-[20px]">{pct}%</span>} label="Test score" />
          <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-primary/50 p-3">
              <span className="block text-[11.5px] text-calm">Score</span>
              <span className="tnum mt-1 block text-[20px] font-bold text-white">{attempt.score ?? 0}<span className="text-[13px] font-normal text-calm">/{questions.length}</span></span>
            </div>
            <div className="rounded-xl border border-[rgb(var(--edge-emerald))] bg-[rgb(var(--tint-emerald))]/40 p-3">
              <span className="block text-[11.5px] text-calm">Right</span>
              <span className="tnum mt-1 block text-[20px] font-bold text-[rgb(var(--hue-emerald))]">{attempt.rightCount}</span>
            </div>
            <div className="rounded-xl border border-[rgb(var(--edge-rose))] bg-[rgb(var(--tint-rose))]/40 p-3">
              <span className="block text-[11.5px] text-calm">Wrong</span>
              <span className="tnum mt-1 block text-[20px] font-bold text-[rgb(var(--hue-rose))]">{attempt.wrongCount}</span>
            </div>
            <div className="rounded-xl border border-border bg-primary/50 p-3">
              <span className="block text-[11.5px] text-calm">Blank</span>
              <span className="tnum mt-1 block text-[20px] font-bold text-calm">{attempt.blankCount}</span>
            </div>
          </div>
        </div>

        {(standing || fp) && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            {standing && (
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone="violet" icon={Award} className="tnum">Rank #{standing.rank} of {standing.total}</Pill>
                <Pill tone="blue" className="tnum">{standing.percentile}th percentile</Pill>
                <Pill tone="slate" className="tnum">Batch avg {standing.cohortAvg}% · Top {standing.topScore}%</Pill>
              </div>
            )}
            {fp && (
              <Pill tone={fpFlags >= 3 ? 'amber' : 'emerald'} icon={fpFlags >= 3 ? ShieldAlert : ShieldCheck}>
                {fpFlags === 0 ? 'Clean CBT focus' : `${fp.tabSwitches} tab switch${fp.tabSwitches === 1 ? '' : 'es'}`}
              </Pill>
            )}
          </div>
        )}
      </div>

      <ol className="mt-6 space-y-3">
        {questions.map((q) => {
          const right = q.given !== null && q.given === q.right;
          const blank = q.given === null;
          return (
            <li key={q.id} className="rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)] sm:p-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="tnum text-[12.5px] font-semibold text-calm">Q{q.n + 1}</span>
                {q.subject && <Pill tone="slate">{q.subject}</Pill>}
                <Pill tone={right ? 'emerald' : blank ? 'slate' : 'rose'} icon={right ? Check : blank ? undefined : X}>
                  {right ? 'Correct' : blank ? 'Skipped' : 'Incorrect'}
                </Pill>
              </div>
              <p className="mt-2.5 whitespace-pre-line text-[15.5px] font-medium leading-[1.5] text-white"><MathText text={q.text} /></p>
              <QuestionMedia imageUrl={q.imageUrl} />
              <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                {q.options.map((opt, idx) => {
                  const isRight = idx === q.right;
                  const isGiven = idx === q.given;
                  return (
                    <li
                      key={idx}
                      className={cn(
                        'flex items-start gap-2 rounded-lg border px-3 py-2 text-[13.5px]',
                        isRight ? 'border-[rgb(var(--edge-emerald))] bg-[rgb(var(--tint-emerald))]/50 text-white'
                          : isGiven ? 'border-[rgb(var(--edge-rose))] bg-[rgb(var(--tint-rose))]/50 text-white'
                            : 'border-border bg-primary/30 text-calm',
                      )}
                    >
                      <span className="tnum font-semibold">{LETTER[idx]}.</span>
                      <span className="min-w-0 flex-1"><MathText text={opt} /></span>
                    </li>
                  );
                })}
              </ul>
              {q.solution && <p className="mt-3 rounded-lg border border-border bg-primary/40 px-3.5 py-2.5 text-[13px] leading-[1.5] text-calm"><MathText text={q.solution} /></p>}
            </li>
          );
        })}
      </ol>
    </Shell>
  );
}
