/** Student sitting or reviewing a teacher-conducted custom test. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { ArrowLeft, ArrowRight, Check, Clock, Flag, LayoutGrid, X } from 'lucide-react';
import type { StudentCustomTestSession } from '../../../shared/views';
import { api, words } from '../../api/client';
import { useAction } from '../../api/useApi';
import { Loading, PageTitle, Problem, Wrong, day } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { Pill, RadialRing } from '../../components/visual';
import { Button, Modal, useConfirm } from '../../components/ui';
import { cn } from '../../lib/cn';
import { usePageTitle } from '../../lib/usePageTitle';
import { clock } from './keeper';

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
  const ask = useConfirm();
  const hand = useAction();
  const latest = useRef(answers);
  latest.current = answers;
  const ended = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persist = useCallback(async (next: Array<number | null>) => {
    setSaveState('saving');
    try {
      const r = await api.put<{ saved: true; over: boolean }>(`/custom-tests/${session.test.id}/answers`, { answers: next });
      setSaveState('saved');
      if (r.over) {
        const res = await api.get<StudentCustomTestSession>(`/custom-tests/${session.test.id}/result`);
        onFinished(res);
      }
    } catch {
      setSaveState('error');
    }
  }, [session.test.id, onFinished]);

  const finish = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const res = await api.post<StudentCustomTestSession>(`/custom-tests/${session.test.id}/submit`, { answers: latest.current });
    onFinished(res);
  }, [session.test.id, onFinished]);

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
    <div className="space-y-3">
      <div className="tnum flex items-center justify-between text-[12.5px] text-calm">
        <span>Answered {done}/{answers.length}</span>
        <span>{marked.size} flagged</span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(36px,1fr))] gap-1.5">
        {session.questions.map((item) => {
          const answered = answers[item.n] !== null;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => { setN(item.n); setAll(false); }}
              className={cn(
                'tnum relative h-9 rounded-md border text-[13px] font-medium',
                answered ? 'border-accent bg-accent text-accent-on' : 'border-border text-calm hover:border-border-strong',
                item.n === n && 'outline outline-2 outline-offset-2 outline-white',
              )}
            >
              {item.n + 1}
              {marked.has(item.n) && <span aria-hidden className={cn('absolute right-0.5 top-0.5 h-2 w-2 rounded-full border', answered ? 'border-white bg-black' : 'border-black bg-white')} />}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-primary pb-28 lg:pb-10">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-primary/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1080px] items-center gap-4 px-4 sm:px-6">
          <p className="min-w-0 flex-1 truncate text-[14.5px] font-semibold text-white">{session.test.title}</p>
          <span className={cn('tnum inline-flex items-center gap-1.5 text-[17px] font-semibold', left < 300 ? 'text-warning' : 'text-white')} role="timer">
            <Clock size={16} aria-hidden />
            {clock(left)}
          </span>
          <Button size="sm" loading={hand.busy} onClick={() => void submit()}>Submit</Button>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1080px] gap-x-10 px-4 pt-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <main id="main" tabIndex={-1} className="min-w-0 outline-none">
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-calm">
            <span className="tnum font-semibold text-white">Q{n + 1} / {session.questions.length}</span>
            {q.subject && <Pill tone="blue">{q.subject}</Pill>}
            {session.test.wrong > 0 && <Pill tone="slate">-{session.test.wrong} wrong</Pill>}
            <span className="ml-auto text-[12px] text-calm-faint">
              {saveState === 'saving' ? 'Saving...' : saveState === 'error' ? 'Retry on next click' : 'Saved'}
            </span>
          </div>
          <p className="mt-4 max-w-[64ch] whitespace-pre-line break-words text-[18px] font-medium leading-[1.55] text-white">{q.text}</p>
          <fieldset className="mt-5 grid gap-2.5">
            <legend className="sr-only">Options for question {n + 1}</legend>
            {q.options.map((opt, idx) => (
              <label
                key={idx}
                className={cn(
                  'flex cursor-pointer items-start gap-3 rounded-[12px] border px-4 py-3 text-[15.5px] leading-[1.5] transition-colors',
                  answers[n] === idx ? 'border-white bg-white/10 text-white' : 'border-border bg-surface text-white/85 hover:border-border-strong',
                )}
              >
                <input type="radio" name={`q-${n}`} className="sr-only" checked={answers[n] === idx} onChange={() => choose(idx)} />
                <span aria-hidden className={cn('mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[12.5px] font-semibold', answers[n] === idx ? 'border-accent bg-accent text-accent-on' : 'border-border-strong text-calm')}>
                  {LETTER[idx]}
                </span>
                <span className="min-w-0 break-words">{opt}</span>
              </label>
            ))}
          </fieldset>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" leftIcon={<Flag size={14} className={marked.has(n) ? 'fill-white text-white' : ''} />} onClick={flag}>
              {marked.has(n) ? 'Flagged' : 'Flag for review'}
            </Button>
            {answers[n] !== null && <Button size="sm" variant="ghost" onClick={() => choose(null)}>Clear</Button>}
          </div>
          <Wrong className="mt-3">{hand.problem}</Wrong>

          <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-2 border-t border-white/10 bg-primary/95 px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 backdrop-blur-md lg:static lg:mt-6 lg:border-0 lg:bg-transparent lg:p-0">
            <Button variant="secondary" disabled={n === 0} leftIcon={<ArrowLeft size={16} />} onClick={() => setN((x) => Math.max(0, x - 1))}>Back</Button>
            <Button variant="secondary" className="lg:hidden" leftIcon={<LayoutGrid size={16} />} onClick={() => setAll(true)}>{done}/{answers.length}</Button>
            {n < session.questions.length - 1 ? (
              <Button className="ml-auto lg:ml-0" rightIcon={<ArrowRight size={16} />} onClick={() => setN((x) => Math.min(session.questions.length - 1, x + 1))}>Next</Button>
            ) : (
              <Button className="ml-auto lg:ml-0" loading={hand.busy} onClick={() => void submit()}>Submit</Button>
            )}
          </div>
        </main>
        <aside className="hidden lg:block" aria-label="Question grid">
          <div className="sticky top-20 rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]">{palette}</div>
        </aside>
      </div>
      <Modal open={all} onClose={() => setAll(false)} title="All questions">{palette}</Modal>
    </div>
  );
}

function Finished({ session }: { session: StudentCustomTestSession }) {
  const { attempt, test, questions } = session;
  const pct = attempt.percent ?? 0;
  return (
    <Shell width="read" title={`Result: ${test.title}`}>
      <PageTitle back={{ to: '/test', label: 'Written tests' }} note={`Submitted ${day(attempt.finishedAt)} · By ${test.author}`}>
        {test.title}
      </PageTitle>

      <div className="mt-6 flex flex-wrap items-center gap-6 rounded-[18px] border border-border bg-surface p-6 shadow-[var(--lift)]">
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
              <p className="mt-2.5 whitespace-pre-line text-[15.5px] font-medium leading-[1.5] text-white">{q.text}</p>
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
                      <span className="min-w-0 flex-1">{opt}</span>
                    </li>
                  );
                })}
              </ul>
              {q.solution && <p className="mt-3 rounded-lg border border-border bg-primary/40 px-3.5 py-2.5 text-[13px] leading-[1.5] text-calm">{q.solution}</p>}
            </li>
          );
        })}
      </ol>
    </Shell>
  );
}
