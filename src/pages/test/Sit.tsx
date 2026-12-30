/** Taking a test: a question, four answers, the clock, and all questions at a glance. Then the result. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, ArrowRight, Flag, LayoutGrid } from 'lucide-react';
import { SUBJECT_NAME } from '../../../shared/cet/papers';
import type { CetAttempt, CetChecked, CetQuestion } from '../../../shared/views';
import { ApiProblem, api, words } from '../../api/client';
import { useAction } from '../../api/useApi';
import { Loading, PageTitle, Problem, Wrong, day, plural } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { LETTER, Options, TestResult, Why } from '../../components/TestResult';
import { Button, Modal, useConfirm } from '../../components/ui';
import { cn } from '../../lib/cn';
import { usePageTitle } from '../../lib/usePageTitle';
import { Keeper, clock, keptAnswers, type Saving } from './keeper';
import { useBegin } from './useBegin';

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

/** The four answers as a group of radio buttons. */
function Choices({ q, value, onChoose }: { q: CetQuestion; value: number | null; onChoose: (i: number) => void }) {
  return (
    <fieldset className="mt-5 grid gap-2">
      <legend className="sr-only">Answers to question {q.n + 1}</legend>
      {q.options.map((o, i) => (
        <label key={i} className={cn('flex cursor-pointer items-start gap-3 rounded-[10px] border px-4 py-3 text-[16px] leading-[1.5] transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white/75', value === i ? 'border-white bg-white/10 text-white' : 'border-border text-white/85 hover:border-border-strong')}>
          <input type="radio" name={`q${q.n}`} className="sr-only" checked={value === i} onChange={() => onChoose(i)} />
          <span aria-hidden className={cn('mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[13px] font-semibold', value === i ? 'border-accent bg-accent text-accent-on' : 'border-border-strong text-calm')}>{LETTER[i]}</span>
          <span className="min-w-0 break-words">{o}</span>
        </label>
      ))}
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
  const ask = useConfirm();
  const hand = useAction();
  const heading = useRef<HTMLHeadingElement>(null);
  const latest = useRef(answers);
  latest.current = answers;

  const keeper = useRef<Keeper | null>(null);
  useEffect(() => {
    const k = (keeper.current = new Keeper({
      rev: a.rev, key, store: store(), on: setSaving,
      send: (rev, packed) => api.put<{ over: boolean }>(`/cet/attempts/${a.id}/answers`, { rev, answers: packed }),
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
  }, [a, key]);
  useEffect(() => {
    if (saving === 'over') void reload();
  }, [saving, reload]);

  const finish = useCallback(async () => {
    await keeper.current?.flush();
    await api.post(`/cet/attempts/${a.id}/finish`);
    await reload();
  }, [a.id, reload]);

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
    <div className="min-h-dvh bg-primary pb-28 lg:pb-10">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-primary/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1080px] items-center gap-4 px-4 sm:px-6">
          <p className="min-w-0 flex-1 truncate text-[14px] text-calm">{a.name}</p>
          <p className={cn('tnum text-[18px] font-semibold', left < 300 ? 'text-warning' : 'text-white')} role="timer" aria-label="Time left">{clock(left)}</p>
          <Button size="sm" loading={hand.busy} onClick={() => void submit()}>Hand in</Button>
        </div>
      </header>
      <p className="sr-only" aria-live="assertive">{said}</p>
      <div className="mx-auto grid max-w-[1080px] gap-x-12 px-4 pt-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <main id="main" tabIndex={-1} className="min-w-0 outline-none">
          <h1 ref={heading} tabIndex={-1} className="tnum text-[14px] font-normal text-calm outline-none">Question {n + 1} of {a.questions.length}, {SUBJECT_NAME[q.subject]}</h1>
          <p className="mt-3 max-w-[64ch] whitespace-pre-line break-words text-[18px] font-medium leading-[1.55]">{q.text}</p>
          <Choices q={q} value={answers[n] ?? null} onChoose={choose} />
          <div className="mt-4 flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1">
            <Button size="sm" variant="ghost" aria-pressed={marked.has(n)} leftIcon={<Flag size={14} aria-hidden className={marked.has(n) ? 'fill-white text-white' : ''} />} onClick={flag}>{marked.has(n) ? 'Marked to look at again' : 'Look at it again later'}</Button>
            {answers[n] !== null && <Button size="sm" variant="ghost" onClick={() => choose(null)}>Clear my answer</Button>}
            <span role="status" className={cn('ml-auto max-w-[40ch] text-[13px]', saving === 'waiting' ? 'text-warning' : 'text-calm-faint')}>{SAVED[saving]}</span>
          </div>
          <Wrong className="mt-3">{hand.problem}</Wrong>
          <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-2 border-t border-white/10 bg-primary/95 px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 backdrop-blur-md lg:static lg:mt-6 lg:border-0 lg:bg-transparent lg:p-0">
            <Button variant="secondary" disabled={n === 0} leftIcon={<ArrowLeft size={16} aria-hidden />} onClick={() => go(n - 1)}>Back</Button>
            <Button variant="secondary" className="lg:hidden" leftIcon={<LayoutGrid size={16} aria-hidden />} onClick={() => setAll(true)}><span className="tnum">{done}/{answers.length}</span><span className="sr-only"> answered. Show all questions</span></Button>
            {n < a.questions.length - 1
              ? <Button className="ml-auto lg:ml-0" rightIcon={<ArrowRight size={16} aria-hidden />} onClick={() => go(n + 1)}>Next</Button>
              : <Button className="ml-auto lg:ml-0" loading={hand.busy} onClick={() => void submit()}>Hand in</Button>}
          </div>
          <p className="mt-6 hidden text-[13px] text-calm-faint lg:block">Keys: 1 to 4 choose, N next, P back, M look at it again later.</p>
        </main>
        <aside className="hidden lg:block" aria-label="All questions"><div className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto pr-1">{map}</div></aside>
      </div>
      <Modal open={all} onClose={() => setAll(false)} title="All questions">{map}</Modal>
    </div>
  );
}

/** Every question as a small square: white is answered, a ring is marked. */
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
  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <section key={g.subject}>
          <h2 className="tnum text-[13px] font-medium text-calm">{SUBJECT_NAME[g.subject]}, {g.list.filter((i) => answers[i] !== null).length} of {g.list.length}</h2>
          <div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(36px,1fr))] gap-1.5">
            {g.list.map((i) => {
              const done = answers[i] !== null;
              return (
                <button key={i} type="button" onClick={() => go(i)} aria-current={i === at ? 'true' : undefined} aria-label={`Question ${i + 1}, ${done ? 'answered' : 'blank'}${marked.has(i) ? ', to look at again' : ''}`}
                  className={cn('tnum relative h-9 rounded-md border text-[13px] font-medium', done ? 'border-accent bg-accent text-accent-on' : 'border-border text-calm hover:border-border-strong', i === at && 'outline outline-2 outline-offset-2 outline-white')}>
                  {i + 1}
                  {marked.has(i) && <span aria-hidden className={cn('absolute right-0.5 top-0.5 h-2 w-2 rounded-full border', done ? 'border-white bg-black' : 'border-black bg-white')} />}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <p className="text-[13px] leading-[1.5] text-calm">White is answered. A dot means you want to look at it again.</p>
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
  return (
    <Shell width="read" title={`Practice: ${a.name}`}>
      <PageTitle back={{ to: a.what.startsWith('topic:') ? `/test/topics/${a.what.slice(6)}` : '/test', label: a.what.startsWith('topic:') ? a.name : 'Written test' }} note={met ? `${right} of ${met} right so far` : 'No clock. The solution comes after each answer.'}>Practice</PageTitle>
      <section className="stage settle settle-1 mt-6 rounded-[14px] p-5 sm:p-8">
        <h2 ref={heading} tabIndex={-1} className="tnum text-[14px] font-normal text-calm outline-none">Question {n + 1} of {list.length}{a.what === `topic:${q.topicId}` ? '' : `, ${q.topic}`}</h2>
        <p className="mt-3 max-w-[64ch] whitespace-pre-line break-words text-[18px] font-medium leading-[1.55]">{q.text}</p>
        {open ? <Options question={q} /> : <Choices q={q} value={null} onChoose={choose} />}
        <div aria-live="polite">{open && <><p className="mt-4 text-[15px] font-semibold">{q.given === q.right ? 'Right.' : 'Not this one.'}</p><Why question={q} /></>}</div>
        <Wrong className="mt-3">{check.problem}</Wrong>
        {open && <Button className="mt-6" size="lg" rightIcon={<ArrowRight size={16} aria-hidden />} onClick={go}>{last ? 'See how it went' : 'Next question'}</Button>}
      </section>
      {met > 0 && !last && <p className="mt-4 text-[14px] text-calm">What you have answered is saved. <Link to="/test" className="text-white underline underline-offset-4">Stop here</Link></p>}
    </Shell>
  );
}

