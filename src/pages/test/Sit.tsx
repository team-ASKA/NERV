/** Taking a test: a question, four answers, the clock, and all questions at a glance. Then the result. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Clock, Flag, LayoutGrid, Maximize2, Minimize2, RotateCcw, ShieldAlert, XCircle } from 'lucide-react';
import { SUBJECT_NAME } from '../../../shared/cet/papers';
import type { CetAttempt, CetChecked, CetQuestion } from '../../../shared/views';
import { ApiProblem, api, words } from '../../api/client';
import { useAction } from '../../api/useApi';
import { MathText } from '../../components/MathText';
import { Loading, PageTitle, Problem, Wrong, day, plural } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { LETTER, Options, TestResult, Why } from '../../components/TestResult';
import { ArtIcon, Pill, SUBJECT_META } from '../../components/visual';
import { Button, Modal, useConfirm } from '../../components/ui';
import { cn } from '../../lib/cn';
import { usePageTitle } from '../../lib/usePageTitle';
import { Keeper, clock, keptAnswers, type Saving } from './keeper';
import { useBegin } from './useBegin';
import { useFairPlay } from './useFairPlay';

const store = (): Storage | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

export default function Sit() {
  const { id = '' } = useParams();
  const [state, setState] = useState<{ id: string; a: CetAttempt; ahead: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const load = useCallback(async () => {
    setProblem(null);
    try {
      const a = await api.get<CetAttempt>(`/cet/attempts/${id}`);
      // How far the server's clock is ahead of this one.
      setState({ id, a, ahead: Date.parse(a.now) - Date.now() });
    } catch (err) {
      setProblem(words(err));
    }
  }, [id]);
  useEffect(() => void load(), [load]);

  const mine = state?.id === id ? state : null;
  if (!mine) return <Shell title="Written test">{problem ? <Problem message={problem} onRetry={() => void load()} /> : <Loading />}</Shell>;
  if (mine.a.finishedAt) return <Finished a={mine.a} />;
  return mine.a.kind === 'practice' ? <Practice key={id} a={mine.a} onDone={load} /> : <Running key={id} a={mine.a} ahead={mine.ahead} reload={load} />;
}

function Finished({ a }: { a: CetAttempt }) {
  const { begin, busy, problem } = useBegin();
  return (
    <Shell width="read" title={`Result: ${a.name}`}>
      <PageTitle back={{ to: '/test', label: 'Written test' }} note={`${a.kind === 'practice' ? 'Practice' : a.kind === 'test' ? 'Subject test' : 'Paper'}, ${day(a.finishedAt)}`}
        actions={a.kind === 'practice' && a.what !== 'mistakes' && <Button variant="secondary" loading={busy} onClick={() => begin({ what: a.what, practice: true })}>Ten more</Button>}>{a.name}</PageTitle>
      <Wrong className="mt-3">{problem}</Wrong>
      <TestResult attempt={a} />
    </Shell>
  );
}

/** The four answers as elevated, tactile radio cards. */
function Choices({ q, value, onChoose }: { q: CetQuestion; value: number | null; onChoose: (i: number) => void }) {
  return (
    <fieldset className="mt-6 grid gap-2.5">
      <legend className="sr-only">Answers to question {q.n + 1}</legend>
      {q.options.map((o, i) => {
        const picked = value === i;
        return (
          <label
            key={i}
            className={cn(
              'group flex cursor-pointer items-start gap-3.5 rounded-[13px] border px-4 py-3.5 text-[15.5px] leading-[1.55] transition-all duration-150 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent',
              picked
                ? 'border-accent bg-[rgb(var(--tint-violet))] text-white ring-1 ring-accent/25 shadow-sm'
                : 'border-border bg-primary/45 text-white/90 hover:border-border-strong hover:bg-primary/80',
            )}
          >
            <input type="radio" name={`q${q.n}`} className="sr-only" checked={picked} onChange={() => onChoose(i)} />
            <span
              aria-hidden
              className={cn(
                'mt-px flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border font-montserrat text-[13px] font-bold transition-colors',
                picked
                  ? 'border-accent bg-accent text-accent-on shadow-sm'
                  : 'border-border-strong bg-surface text-calm group-hover:border-accent/50 group-hover:text-white',
              )}
            >
              {LETTER[i]}
            </span>
            <span className="min-w-0 flex-1 break-words pt-0.5"><MathText text={o} /></span>
            {picked && (
              <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-accent-on">
                <Check size={12} strokeWidth={3} />
              </span>
            )}
          </label>
        );
      })}
    </fieldset>
  );
}

/** Keys for those who have a keyboard: 1 to 4 or A to D choose, N and P move, M marks. */
function useKeys(act: { choose: (i: number) => void; go: (by: number) => void; mark?: () => void }) {
  const now = useRef(act);
  now.current = act;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[role="dialog"]')) return;
      const k = e.key.toLowerCase();
      const i = '1234'.includes(k) ? Number(k) - 1 : 'abcd'.indexOf(k);
      if (k.length === 1 && i >= 0) now.current.choose(i);
      else if (k === 'n') now.current.go(1);
      else if (k === 'p') now.current.go(-1);
      else if (k === 'm') now.current.mark?.();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
}

const SAVED: Record<Saving, string> = { saved: 'Saved', saving: 'Saving', waiting: 'No connection. Your answers are kept here and sent when it is back.', elsewhere: '', over: '' };

function Running({ a, ahead, reload }: { a: CetAttempt; ahead: number; reload: () => Promise<void> }) {
  usePageTitle(a.name);
  const key = `nerv.test.${a.id}`;
  const [answers, setAnswers] = useState<Array<number | null>>(() => keptAnswers(store(), key, a.questions.length) ?? a.questions.map((q) => q.given));
  const [marked, setMarked] = useState<ReadonlySet<number>>(new Set());
  const [n, setN] = useState(() => Math.max(0, a.questions.findIndex((q) => q.given === null)));
  const [saving, setSaving] = useState<Saving>('saved');
  const [all, setAll] = useState(false);
  const [left, setLeft] = useState(() => (Date.parse(a.endsAt!) - Date.now() - ahead) / 1000);
  const [said, setSaid] = useState('');
  const [sectionSpent, setSectionSpent] = useState<Record<string, number>>({});
  const fairPlay = useFairPlay(true);
  const ask = useConfirm();
  const hand = useAction();
  const heading = useRef<HTMLHeadingElement>(null);
  const latest = useRef(answers);
  latest.current = answers;
  const activeSubjectRef = useRef<string>(a.questions[n]?.subject ?? '');
  activeSubjectRef.current = a.questions[n]?.subject ?? '';

  const keeper = useRef<Keeper | null>(null);
  useEffect(() => {
    const k = (keeper.current = new Keeper({
      rev: a.rev, key, store: store(), on: setSaving,
      send: (rev, packed) => api.put<{ over: boolean }>(`/cet/attempts/${a.id}/answers`, { rev, answers: packed, fairPlay: fairPlay.ref.current }),
      isElsewhere: (err) => err instanceof ApiProblem && err.code === 'conflict',
    }));
    // Answers this browser could not send the last time.
    if (keptAnswers(store(), key, a.questions.length)) k.change(latest.current);
    const away = () => document.visibilityState === 'hidden' && void k.flush();
    document.addEventListener('visibilitychange', away);
    return () => {
      document.removeEventListener('visibilitychange', away);
      void k.flush().finally(() => k.stop());
    };
  }, [a, key, fairPlay.ref]);
  useEffect(() => {
    if (saving === 'over') void reload();
  }, [saving, reload]);

  const finish = useCallback(async () => {
    await keeper.current?.flush();
    await api.post(`/cet/attempts/${a.id}/finish`, { fairPlay: fairPlay.ref.current });
    await reload();
  }, [a.id, reload, fairPlay.ref]);

  const { run } = hand;
  const ended = useRef(false);
  useEffect(() => {
    const t = setInterval(() => {
      const s = (Date.parse(a.endsAt!) - Date.now() - ahead) / 1000;
      setLeft((was) => {
        for (const m of [30, 10, 5, 1]) if (was > m * 60 && s <= m * 60) setSaid(`${plural(m, 'minute')} left`);
        return s;
      });
      if (s <= 0 && !ended.current) {
        ended.current = true;
        void run(finish);
      }
    }, 500);
    return () => clearInterval(t);
  }, [a.endsAt, ahead, finish, run]);

  useEffect(() => {
    if (!a.sections?.length) return;
    const t = setInterval(() => {
      const subj = activeSubjectRef.current;
      if (subj) setSectionSpent((prev) => ({ ...prev, [subj]: (prev[subj] ?? 0) + 1 }));
    }, 1000);
    return () => clearInterval(t);
  }, [a.sections]);

  const choose = (i: number | null) => {
    if (left <= 0) return;
    const next = answers.slice();
    next[n] = i;
    setAnswers(next);
    keeper.current?.change(next);
  };
  const go = (to: number) => {
    setN(Math.max(0, Math.min(a.questions.length - 1, to)));
    setAll(false);
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };
  const flag = () => setMarked((s) => {
    const next = new Set(s);
    if (!next.delete(n)) next.add(n);
    return next;
  });
  useKeys({ choose, go: (by) => go(n + by), mark: flag });

  const q = a.questions[n]!;
  const done = answers.filter((x) => x !== null).length;
  const blank = answers.length - done;
  const pct = a.questions.length > 0 ? Math.round((done / a.questions.length) * 100) : 0;
  const subjectMeta = SUBJECT_META[q.subject];
  const isFlagged = marked.has(n);
  const submit = async () => {
    const sure = await ask({
      title: 'Hand in the test?',
      body: `${done} answered, ${blank} blank${marked.size ? `, ${marked.size} you wanted to look at again` : ''}. ${clock(left)} are left. You cannot come back to it after this.`,
      action: 'Hand it in', cancel: 'Keep working',
    });
    if (sure) await run(finish);
  };
  const map = <Map questions={a.questions} answers={answers} marked={marked} at={n} go={go} />;

  if (saving === 'elsewhere') {
    return (
      <Shell title={a.name}>
        <div className="mt-6 rounded-[14px] border border-border bg-surface p-6">
          <p role="alert" className="max-w-[56ch] text-[15px] leading-[1.55]">This test is also open in another window, and newer answers were saved there. Carry on in one window only.</p>
          <Button className="mt-4" onClick={() => window.location.reload()}>Load the newer answers here</Button>
        </div>
      </Shell>
    );
  }
  return (
    <div className="min-h-dvh bg-primary pb-28 lg:pb-12">
      {/* Crisp sticky exam header with live progress bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1120px] items-center gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <ArtIcon kind="written" size="xs" />
            <p className="min-w-0 truncate font-montserrat text-[15px] font-bold tracking-[-0.01em] text-white">{a.name}</p>
            <span className="tnum hidden shrink-0 rounded-full border border-border bg-primary px-2.5 py-0.5 text-[12px] font-medium text-calm sm:inline-flex">
              {done}/{answers.length} answered
            </span>
          </div>
          <div
            className={cn(
              'tnum inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[14.5px] font-bold tracking-tight transition-colors',
              left < 60
                ? 'border-[rgb(var(--edge-rose))] bg-[rgb(var(--tint-rose))] text-[rgb(var(--hue-rose))]'
                : left < 300
                  ? 'border-[rgb(var(--edge-amber))] bg-[rgb(var(--tint-amber))] text-[rgb(var(--hue-amber))]'
                  : 'border-border bg-primary text-white',
            )}
            role="timer"
            aria-label="Time left"
          >
            <Clock size={14} aria-hidden />
            {clock(left)}
          </div>
          {fairPlay.counts.tabSwitches > 0 && (
            <span
              title="Tab switches are logged for CBT fair play"
              className="tnum hidden shrink-0 items-center gap-1 rounded-full border border-[rgb(var(--edge-amber))] bg-[rgb(var(--tint-amber))] px-2.5 py-1 text-[11.5px] font-semibold text-[rgb(var(--hue-amber))] md:inline-flex"
            >
              <ShieldAlert size={12} aria-hidden />
              {fairPlay.counts.tabSwitches} switch{fairPlay.counts.tabSwitches === 1 ? '' : 'es'}
            </span>
          )}
          <button
            type="button"
            onClick={fairPlay.toggleFullscreen}
            title={fairPlay.isFullscreen ? 'Exit fullscreen' : 'Exam fullscreen mode'}
            aria-label={fairPlay.isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-primary text-calm hover:text-white sm:inline-flex"
          >
            {fairPlay.isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
          <Button size="sm" loading={hand.busy} onClick={() => void submit()}>Hand in</Button>
        </div>
        {a.sections && a.sections.length > 0 && (
          <div className="border-t border-border/70 bg-primary/70">
            <div className="mx-auto flex max-w-[1120px] items-center gap-2 overflow-x-auto px-4 py-1.5 sm:px-6">
              <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.06em] text-calm-faint">Section clocks</span>
              {a.sections.map((sec) => {
                const spent = sectionSpent[sec.subject] ?? 0;
                const rem = Math.max(0, sec.minutes * 60 - spent);
                const over = spent > sec.minutes * 60;
                const activeSec = q.subject === sec.subject;
                const firstIdx = a.questions.findIndex((item) => item.subject === sec.subject);
                return (
                  <button
                    key={sec.subject}
                    type="button"
                    onClick={() => firstIdx >= 0 && go(firstIdx)}
                    className={cn(
                      'tnum inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium transition-colors',
                      activeSec
                        ? over
                          ? 'border-[rgb(var(--edge-rose))] bg-[rgb(var(--tint-rose))] text-[rgb(var(--hue-rose))]'
                          : 'border-accent bg-[rgb(var(--tint-violet))] text-white'
                        : 'border-border bg-surface text-calm hover:text-white',
                    )}
                  >
                    <span>{SUBJECT_NAME[sec.subject]}</span>
                    <span className="opacity-80">{over ? 'Over' : clock(rem)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="h-[2.5px] w-full bg-border/60" aria-hidden="true">
          <div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${pct}%` }} />
        </div>
      </header>

      <p className="sr-only" aria-live="assertive">{said}</p>

      <div className="mx-auto grid max-w-[1120px] gap-6 px-4 pt-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_316px] lg:items-start">
        <main id="main" tabIndex={-1} className="min-w-0 outline-none">
          {/* Elevated question card */}
          <div className="rounded-[18px] border border-border bg-surface p-5 shadow-[var(--lift)] sm:p-7">
            <div className="flex flex-wrap items-center gap-2 border-b border-border pb-4">
              <h1 ref={heading} tabIndex={-1} className="tnum inline-flex items-center rounded-full border border-[rgb(var(--edge-violet))] bg-[rgb(var(--tint-violet))] px-2.5 py-0.5 text-[12px] font-semibold text-[rgb(var(--hue-violet))] outline-none">
                Question {n + 1} of {a.questions.length}
              </h1>
              <Pill tone={subjectMeta.tone} icon={subjectMeta.icon}>{SUBJECT_NAME[q.subject]}</Pill>
              <div className="ml-auto flex items-center gap-2">
                <span
                  role="status"
                  className={cn(
                    'inline-flex items-center gap-1.5 text-[12px] font-medium',
                    saving === 'waiting' ? 'text-[rgb(var(--hue-amber))]' : 'text-calm-faint',
                  )}
                >
                  <span className={cn('h-1.5 w-1.5 rounded-full', saving === 'waiting' ? 'bg-[#F59E0B]' : saving === 'saving' ? 'animate-pulse bg-accent' : 'bg-[#10B981]')} aria-hidden />
                  <span className="max-w-[28ch] truncate">{SAVED[saving]}</span>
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

            <p className="mt-5 max-w-[64ch] whitespace-pre-line break-words text-[18px] font-medium leading-[1.6] text-white sm:text-[19px]">
              <MathText text={q.text} />
            </p>

            <Choices q={q} value={answers[n] ?? null} onChoose={choose} />

            <Wrong className="mt-4">{hand.problem}</Wrong>

            {/* Card footer actions (desktop navigation + clear answer) */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <div className="flex items-center gap-2">
                {answers[n] !== null ? (
                  <Button size="sm" variant="ghost" leftIcon={<RotateCcw size={13} aria-hidden />} onClick={() => choose(null)}>
                    Clear answer
                  </Button>
                ) : (
                  <span className="text-[12.5px] text-calm-faint">Pick one option or skip for now</span>
                )}
              </div>
              <div className="hidden items-center gap-2 lg:flex">
                <Button variant="secondary" disabled={n === 0} leftIcon={<ArrowLeft size={16} aria-hidden />} onClick={() => go(n - 1)}>
                  Back
                </Button>
                {n < a.questions.length - 1 ? (
                  <Button rightIcon={<ArrowRight size={16} aria-hidden />} onClick={() => go(n + 1)}>Next</Button>
                ) : (
                  <Button loading={hand.busy} onClick={() => void submit()}>Hand in</Button>
                )}
              </div>
            </div>
          </div>

          {/* Subtle keyboard hints on desktop */}
          <div className="mt-3 hidden flex-wrap items-center gap-x-4 gap-y-1.5 px-1 text-[12px] text-calm-faint lg:flex">
            <span className="inline-flex items-center gap-1.5"><kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-calm">1–4</kbd> choose</span>
            <span className="inline-flex items-center gap-1.5"><kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-calm">N</kbd> next</span>
            <span className="inline-flex items-center gap-1.5"><kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-calm">P</kbd> back</span>
            <span className="inline-flex items-center gap-1.5"><kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-calm">M</kbd> flag</span>
          </div>

          {/* Mobile sticky bottom navigation bar */}
          <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-2 border-t border-border bg-surface/95 px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 backdrop-blur-md lg:hidden">
            <Button variant="secondary" disabled={n === 0} leftIcon={<ArrowLeft size={16} aria-hidden />} onClick={() => go(n - 1)}>Back</Button>
            <Button variant="secondary" leftIcon={<LayoutGrid size={16} aria-hidden />} onClick={() => setAll(true)}>
              <span className="tnum">{done}/{answers.length}</span>
              <span className="sr-only"> answered. Show all questions</span>
            </Button>
            {n < a.questions.length - 1
              ? <Button className="ml-auto" rightIcon={<ArrowRight size={16} aria-hidden />} onClick={() => go(n + 1)}>Next</Button>
              : <Button className="ml-auto" loading={hand.busy} onClick={() => void submit()}>Hand in</Button>}
          </div>
        </main>

        <aside className="hidden lg:block" aria-label="All questions">
          <div className="sticky top-[88px] max-h-[calc(100dvh-6.5rem)] overflow-y-auto rounded-[18px] border border-border bg-surface p-4 shadow-[var(--lift)]">
            {map}
          </div>
        </aside>
      </div>
      <Modal open={all} onClose={() => setAll(false)} title="All questions">{map}</Modal>
    </div>
  );
}

/** Question navigator with status summary, clear current ring, amber review dots, and a visual swatch legend. */
function Map({ questions, answers, marked, at, go }: { questions: CetQuestion[]; answers: Array<number | null>; marked: ReadonlySet<number>; at: number; go: (n: number) => void }) {
  const groups = useMemo(() => {
    const out: Array<{ subject: CetQuestion['subject']; list: number[] }> = [];
    for (const q of questions) {
      const last = out[out.length - 1];
      if (last?.subject === q.subject) last.list.push(q.n);
      else out.push({ subject: q.subject, list: [q.n] });
    }
    return out;
  }, [questions]);
  const doneCount = answers.filter((x) => x !== null).length;
  const leftCount = answers.length - doneCount;

  return (
    <div className="space-y-4">
      {/* Compact status counters */}
      <div className="grid grid-cols-3 gap-1.5">
        <div className="rounded-[10px] border border-[rgb(var(--edge-violet))] bg-[rgb(var(--tint-violet))]/70 px-2.5 py-2 text-center">
          <span className="tnum block font-montserrat text-[16px] font-bold leading-none text-[rgb(var(--hue-violet))]">{doneCount}</span>
          <span className="mt-1 block text-[11px] font-medium text-calm">Answered</span>
        </div>
        <div className="rounded-[10px] border border-[rgb(var(--edge-amber))] bg-[rgb(var(--tint-amber))]/70 px-2.5 py-2 text-center">
          <span className="tnum block font-montserrat text-[16px] font-bold leading-none text-[rgb(var(--hue-amber))]">{marked.size}</span>
          <span className="mt-1 block text-[11px] font-medium text-calm">Flagged</span>
        </div>
        <div className="rounded-[10px] border border-border bg-primary/60 px-2.5 py-2 text-center">
          <span className="tnum block font-montserrat text-[16px] font-bold leading-none text-white">{leftCount}</span>
          <span className="mt-1 block text-[11px] font-medium text-calm">Left</span>
        </div>
      </div>

      {/* Subject groups */}
      <div className="space-y-4">
        {groups.map((g) => {
          const groupDone = g.list.filter((i) => answers[i] !== null).length;
          return (
            <section key={g.subject}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[12.5px] font-semibold text-white">{SUBJECT_NAME[g.subject]}</h2>
                <span className="tnum text-[11.5px] font-medium text-calm-faint">{groupDone}/{g.list.length}</span>
              </div>
              <div className="mt-2 grid grid-cols-5 gap-1.5">
                {g.list.map((i) => {
                  const done = answers[i] !== null;
                  const current = i === at;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => go(i)}
                      aria-current={current ? 'true' : undefined}
                      aria-label={`Question ${i + 1}, ${done ? 'answered' : 'blank'}${marked.has(i) ? ', to look at again' : ''}`}
                      className={cn(
                        'tnum relative flex h-9 items-center justify-center rounded-[9px] border text-[13px] font-semibold transition-all',
                        done
                          ? 'border-accent bg-accent text-accent-on shadow-sm'
                          : current
                            ? 'border-accent bg-[rgb(var(--tint-violet))] text-[rgb(var(--hue-violet))]'
                            : 'border-border bg-primary/55 text-calm hover:border-border-strong hover:bg-primary hover:text-white',
                        current && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
                      )}
                    >
                      {i + 1}
                      {marked.has(i) && (
                        <span
                          aria-hidden
                          className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#F59E0B] ring-2 ring-surface"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Crisp visual swatch legend */}
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 border-t border-border pt-3 text-[11.5px] text-calm">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-[4px] bg-accent" aria-hidden />
          Answered
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-[4px] border border-border-strong bg-primary/60" aria-hidden />
          Unanswered
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-[4px] border border-accent bg-[rgb(var(--tint-violet))] ring-1 ring-accent" aria-hidden />
          Current
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" aria-hidden />
          Flagged
        </span>
      </div>
    </div>
  );
}

function Practice({ a, onDone }: { a: CetAttempt; onDone: () => Promise<void> }) {
  const [list, setList] = useState(a.questions);
  const [n, setN] = useState(() => Math.max(0, a.questions.findIndex((q) => q.given === null)));
  const check = useAction();
  const q = list[n]!;
  const open = q.right !== undefined;
  const last = list.every((x) => x.given !== null);
  const heading = useRef<HTMLHeadingElement>(null);
  const choose = (choice: number) => {
    if (open || check.busy) return;
    void check.run(async () => {
      const r = await api.post<CetChecked>(`/cet/attempts/${a.id}/check`, { n, choice });
      setList((l) => l.map((x) => (x.n === n ? { ...x, given: r.chosen, right: r.right, solution: r.solution } : x)));
    });
  };
  const go = () => {
    if (!open) return;
    if (last) return void onDone();
    const next = list.findIndex((x) => x.given === null);
    setN(next);
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };
  useKeys({ choose, go });
  const right = list.filter((x) => x.given !== null && x.given === x.right).length;
  const met = list.filter((x) => x.given !== null).length;
  const subjectMeta = SUBJECT_META[q.subject];
  const progress = list.length > 0 ? Math.round((met / list.length) * 100) : 0;

  return (
    <Shell width="read" title={`Practice: ${a.name}`}>
      <PageTitle back={{ to: a.what.startsWith('topic:') ? `/test/topics/${a.what.slice(6)}` : '/test', label: a.what.startsWith('topic:') ? a.name : 'Written test' }} note={met ? `${right} of ${met} right so far` : 'No clock. The solution comes after each answer.'}>Practice</PageTitle>

      <section className="settle settle-1 mt-6 overflow-hidden rounded-[18px] border border-border bg-surface shadow-[var(--lift)]">
        <div className="h-1 w-full bg-primary" aria-hidden="true">
          <div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>
        <div className="p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-2 border-b border-border pb-4">
            <h2 ref={heading} tabIndex={-1} className="tnum inline-flex items-center rounded-full border border-[rgb(var(--edge-violet))] bg-[rgb(var(--tint-violet))] px-2.5 py-0.5 text-[12px] font-semibold text-[rgb(var(--hue-violet))] outline-none">
              Question {n + 1} of {list.length}
            </h2>
            <Pill tone={subjectMeta.tone} icon={subjectMeta.icon}>{SUBJECT_NAME[q.subject]}</Pill>
            {a.what !== `topic:${q.topicId}` && <Pill tone="slate">{q.topic}</Pill>}
          </div>

          <p className="mt-5 max-w-[64ch] whitespace-pre-line break-words text-[18px] font-medium leading-[1.6] text-white sm:text-[19px]"><MathText text={q.text} /></p>
          {open ? <Options question={q} /> : <Choices q={q} value={null} onChoose={choose} />}
          <div aria-live="polite">
            {open && (
              <div
                className={cn(
                  'mt-5 rounded-[14px] border p-4',
                  q.given === q.right
                    ? 'border-[rgb(var(--edge-emerald))] bg-[rgb(var(--tint-emerald))]/60'
                    : 'border-[rgb(var(--edge-rose))] bg-[rgb(var(--tint-rose))]/60',
                )}
              >
                <p className={cn('inline-flex items-center gap-2 text-[14.5px] font-semibold', q.given === q.right ? 'text-[rgb(var(--hue-emerald))]' : 'text-[rgb(var(--hue-rose))]')}>
                  {q.given === q.right ? <CheckCircle2 size={16} aria-hidden /> : <XCircle size={16} aria-hidden />}
                  {q.given === q.right ? 'Right.' : 'Not this one.'}
                </p>
                <Why question={q} />
              </div>
            )}
          </div>
          <Wrong className="mt-3">{check.problem}</Wrong>
          {open && <Button className="mt-6" size="lg" rightIcon={<ArrowRight size={16} aria-hidden />} onClick={go}>{last ? 'See how it went' : 'Next question'}</Button>}
        </div>
      </section>
      {met > 0 && !last && <p className="mt-4 text-[14px] text-calm">What you have answered is saved. <Link to="/test" className="text-white underline underline-offset-4">Stop here</Link></p>}
    </Shell>
  );
}

