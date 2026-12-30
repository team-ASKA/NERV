/** The student's first page: the next interview, what the teacher asked for, and what to practise. */
import { Link } from 'react-router';
import { ArrowRight, Check } from 'lucide-react';
import type { AssignmentForStudent, LearnHome } from '../../../shared/views';
import { api } from '../../api/client';
import { useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { Go, LinkButton, PageTitle, Rows, Score, Section, Stage, Stale, Wrong, ago, day, due, kindOf, lower, pending, plural, sentence, textLink } from '../../components/parts';
import { Button } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useSession } from '../../session/SessionContext';
import { clockOf, sizeWords } from '../../../shared/cet/what';
import { useBegin } from '../test/useBegin';
import { useStart } from './useStart';

export default function Home() {
  const { me } = useSession();
  const home = useApi<LearnHome>('/learn');
  const { data } = home;
  const first = me?.name?.split(' ')[0];
  const week = data?.week;
  return (
    <Shell title="Home">
      <PageTitle note={data && (week ? `Week ${week.number} of ${week.of}: ${lower(week.title)}.${data.streak > 1 ? ` You have practised ${data.streak} days in a row.` : ''}` : me?.batch && Date.parse(me.batch.startsOn) > Date.now() ? `Your course starts on ${day(me.batch.startsOn)}. You can practise until then.` : data.history.length ? 'Each interview is built from what you still need to work on.' : `Welcome${me?.institute ? ` to ${me.institute.name} on NERV` : ''}.`)}>
        {first ? <>Hello, <span className="font-cursive text-[1.25em] font-semibold tracking-normal">{first}.</span></> : 'Hello.'}
      </PageTitle>
      {pending(home) ?? <Content data={data!} home={home} />}
      <Stale problem={data ? home.problem : null} />
    </Shell>
  );
}

function Content({ data, home }: { data: LearnHome; home: ReturnType<typeof useApi<LearnHome>> }) {
  const news = data.announcements.filter((a) => !a.read);
  const tasks = data.assignments.filter((t) => !t.doneAt);
  const weak = data.topics.filter((t) => t.due || t.standing === 'weak').sort((a, b) => Number(b.safety) - Number(a.safety)).slice(0, 3);
  const last = data.history.slice(-3).reverse();
  const spent = spentOf(data);
  const theme = data.topics.filter((t) => t.thisWeek);
  const strong = theme.filter((t) => t.standing === 'strong').length;
  const seen = (id: string) => {
    home.set((d) => ({ ...d, announcements: d.announcements.map((a) => (a.id === id ? { ...a, read: true } : a)) }));
    api.post(`/announcements/${id}/read`).catch(() => undefined);
  };
  return (
    <>
      {data.history.length || data.active ? <Today data={data} /> : <First data={data} />}

      {(tasks.length > 0 || data.comments.length > 0 || news.length > 0) && (
        <Section title="From your teacher">
          <Rows>
            {news.map((a) => (
              <li key={a.id} className="py-4">
                <h3 className="text-[15px] font-medium">{a.title}</h3>
                {a.body && <p className="mt-1 max-w-[62ch] whitespace-pre-line text-[14px] leading-[1.55] text-calm">{a.body}</p>}
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 text-[13px] text-calm">{a.author}, {ago(a.at).toLowerCase()}<button type="button" onClick={() => seen(a.id)} aria-label={`Got it: ${a.title}`} className={textLink}>Got it</button></p>
              </li>
            ))}
            {data.comments.map((c) => <Go key={c.interviewId + c.at} to={`/reports/${c.interviewId}`} title={`${c.author} wrote about your interview`} detail={ago(c.at)} />)}
            {tasks.map((t) => <Task key={t.id} task={t} spent={spent} />)}
          </Rows>
        </Section>
      )}

      {(data.history.length > 0 || data.mistakes > 0 || weak.length > 0) && (
        <Section title="Worth another look">
          <Rows>
            <Go to="/training" title="Training ground" detail="A map of what you know, and what to work on next" />
            {data.mistakes > 0 && <Go to="/practice?mode=mistakes" title="Go over your mistakes" detail={`${plural(data.mistakes, 'question')} you scored 2 or less on`} />}
            {weak.map((t) => <Go key={t.id} to={`/practice?topic=${encodeURIComponent(t.id)}`} title={sentence(t.name)} detail={t.standing === 'weak' ? (t.safety ? 'Needs work, and it is about safety' : 'Needs work') : 'Due for revision'} />)}
          </Rows>
        </Section>
      )}

      <Section title="Your course">
        <Rows>
          <Go to="/course" title={data.week ? `Week ${data.week.number}: ${lower(data.week.title)}` : 'The thirteen weeks'} detail={data.week && theme.length ? `${strong} of ${plural(theme.length, 'topic')} strong. Every lesson is here` : 'A lesson for every topic'} />
          <Go to="/interviews#companies" title="Company rooms" detail="How each company chooses, and an interview in its style" />
          {data.history.length > 0 && !data.formFilled && <Go to="/form" title="Fill in your form" detail="The panel reads it and asks about you. Three minutes" />}
        </Rows>
      </Section>

      {last.length > 0 && (
        <Section title="Your last reports" action={<Link to="/reports" className={textLink}>See all</Link>}>
          <Rows>
            {last.map((h) => (
              <li key={h.id}>
                <Link to={`/reports/${h.id}`} className="flex items-center justify-between gap-4 py-3.5 hover:bg-white/[0.03]">
                  <span className="text-[15px]">{day(h.date)}{h.benchmark && <span className="text-calm">, progress test</span>}</span>
                  <Score of={{ percent: h.percent, report: 'ready' }} />
                </Link>
              </li>
            ))}
          </Rows>
        </Section>
      )}
    </>
  );
}

/** Why no interview can be started now, or null. */
function spentOf({ allowance: a }: LearnHome): string | null {
  return a.limit !== null && a.total >= a.limit ? 'No interviews left' : a.today >= a.perDay ? 'Tomorrow' : null;
}

interface Step {
  key: string;
  title: string;
  detail: string;
  done: boolean;
  /** What to press. A step may be done more than once. */
  to?: string;
  press?: () => void;
  verb: string;
}

/** Steps in the order to do them. The first one that is not done is the one that is lit. */
function Steps({ steps, busy }: { steps: Step[]; busy: boolean }) {
  const now = steps.findIndex((s) => !s.done);
  return (
    <ol className="mt-5 divide-y divide-white/10 border-t border-white/10">
      {steps.map((s, i) => {
        const look = { variant: i === now ? 'primary' : 'secondary', className: 'shrink-0' } as const;
        return (
          <li key={s.key} className="flex items-center gap-3.5 py-4 sm:gap-5">
            <span className={cn('tnum flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-[14px] font-semibold', s.done ? 'border-transparent bg-success/15 text-success' : i === now ? 'border-white bg-white text-black' : 'border-white/25 text-calm')}>
              {s.done ? <><Check size={16} aria-hidden /><span className="sr-only">Done</span></> : i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn('block text-[15px] font-medium', s.done && 'text-calm')}>{s.title}</span>
              <span className="block text-[13px] leading-[1.45] text-calm">{s.detail}</span>
            </span>
            {s.to ? <LinkButton {...look} to={s.to} aria-label={`${s.verb}: ${s.title}`}>{s.verb}</LinkButton>
              : s.press ? <Button {...look} disabled={busy} aria-label={`${s.verb}: ${s.title}`} onClick={s.press}>{s.verb}</Button> : null}
          </li>
        );
      })}
    </ol>
  );
}

const title = 'font-montserrat text-[24px] font-bold tracking-[-0.02em] sm:text-[26px]';
const note = 'mt-2 max-w-[56ch] text-[15px] leading-[1.55] text-calm';

/** Before the first interview: what this is, and three short steps into it. */
function First({ data }: { data: LearnHome }) {
  const { start, busy, problem } = useStart();
  const drill = data.kinds.find((k) => k.kind === 'drill')!;
  return (
    <Stage className="mt-6">
      <h2 className={title}>Start here</h2>
      <p className={note}>NERV interviews you aloud, as a company would, and then shows you how to answer better. Three short steps, and you know how it works.</p>
      <Steps
        busy={busy}
        steps={[
          { key: 'try', title: 'Answer one question', detail: 'Speak or type. It also tests your microphone. 2 minutes', done: data.practiceDone > 0, to: '/practice', verb: data.practiceDone > 0 ? 'Again' : 'Try it' },
          { key: 'form', title: 'Tell the panel about you', detail: 'Your marks, hobbies and family, as on a real form. 3 minutes', done: data.formFilled, to: '/form', verb: data.formFilled ? 'Look' : 'Fill in' },
          { key: 'interview', title: 'Do your first interview', detail: `${drill.questions} questions, about ${drill.minutes} minutes. Nobody expects you to be good yet`, done: false, press: () => start({ kind: 'drill' }), verb: 'Start' },
        ]}
      />
      <Wrong className="mt-2">{problem}</Wrong>
      <p className="border-t border-white/10 pt-4 text-[14px] text-calm">Microphone trouble, or a question? <Link to="/help" className="text-white underline underline-offset-4">Open Help</Link></p>
    </Stage>
  );
}

/** The day's plan. */
function Today({ data }: { data: LearnHome }) {
  const { start, busy, problem } = useStart();
  const { allowance: a, active, today: t } = data;
  const spent = spentOf(data);
  const kind = data.kinds.find((k) => k.kind === data.next.kind) ?? data.kinds[0]!;
  if (active) {
    return (
      <Stage className="mt-6">
        <h2 className={title}>You have an interview open</h2>
        <p className={note}>{kindOf(active.plan.kind, active.plan.company)}, started {ago(active.startedAt).toLowerCase()}. Your answers so far are saved.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <LinkButton to={`/interviews/${active.id}`} size="lg" rightIcon={<ArrowRight size={16} aria-hidden />}>Carry on</LinkButton>
          <Button size="lg" variant="ghost" loading={busy} onClick={() => start({ replace: true })}>End it and start a new one</Button>
        </div>
        <Wrong className="mt-4">{problem}</Wrong>
      </Stage>
    );
  }
  const steps: Step[] = [
    ...(t.lesson ? [{ key: 'lesson', title: `Read: ${lower(t.lesson.name)}`, detail: 'One short lesson, about 3 minutes', done: t.lesson.read, to: `/lessons/${encodeURIComponent(t.lesson.id)}`, verb: 'Read' }] : []),
    { key: 'practice', title: `Answer ${t.practice.of} practice questions`, detail: t.practice.done ? `${t.practice.done} done today` : 'Marked at once, on what you need most', done: t.practice.done >= t.practice.of, to: '/practice', verb: 'Practise' },
    ...(t.written ? [{
      key: 'written', title: `Answer ${t.written.of} written-test questions`, detail: [t.written.topic && `This week: ${lower(t.written.topic.name)}`, t.written.done > 0 && `${t.written.done} done today`].filter(Boolean).join('. ') || 'Go back to what is weak',
      done: t.written.done >= t.written.of, to: t.written.topic ? `/test/topics/${t.written.topic.id}` : '/test', verb: 'Open',
    }] : []),
    {
      key: 'interview', title: kind.label, done: a.today > 0, verb: 'Start',
      detail: spent ? (spent === 'Tomorrow' ? 'The next one opens tomorrow' : 'Every interview in your course is done') : `${kind.questions} questions aloud, about ${kind.minutes} minutes${data.week?.benchmark && kind.kind === 'mock' ? '. This is a progress test' : ''}`,
      ...(spent ? {} : { press: () => start({ kind: kind.kind }) }),
    },
  ];
  const done = steps.filter((s) => s.done).length;
  return (
    <Stage className="mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className={title}>{done === steps.length ? 'Today is done' : 'Your plan for today'}</h2>
        <p className="tnum text-[14px] text-calm">{done} of {steps.length} done</p>
      </div>
      {done === steps.length && <p className={note}>Good work. Rest, or carry on if you like.</p>}
      <Steps steps={steps} busy={busy} />
      <Wrong className="mt-2">{problem}</Wrong>
      <p className="tnum border-t border-white/10 pt-4 text-[13px] text-calm">
        {a.today} of {a.perDay} interviews done today{a.limit !== null && `, ${a.total} of ${a.limit} in the course`}. <Link to="/interviews" className="font-medium text-white underline underline-offset-4">Choose another kind of interview</Link>
      </p>
    </Stage>
  );
}

/** `spent` says why an interview cannot be started now, when it cannot. */
function Task({ task: t, spent }: { task: AssignmentForStudent; spent: string | null }) {
  const interview = useStart();
  const test = useBegin();
  const busy = interview.busy || test.busy;
  const problem = interview.problem ?? test.problem;
  const when = due(t.dueOn);
  const topic = t.topic ? sentence(t.topic) : null;
  const what =
    t.type === 'interview' ? `${kindOf(t.kind, t.company)}${topic ? ` on ${lower(topic)}` : ''}`
    : t.type === 'test' ? sizeWords(t.paper ?? '')
    : t.type === 'lesson' ? `Read the lesson on ${lower(topic ?? 'this topic')}`
    : `${plural(t.amount ?? 1, 'practice answer')}${topic ? ` on ${lower(topic)}` : ''}${t.soFar > 0 ? `, ${t.soFar} done` : ''}`;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-[15px] font-medium">{t.title || what}</p>
        {t.title && t.title !== what && <p className="text-[14px] text-calm">{what}</p>}
        {t.note && <p className="mt-1 max-w-[60ch] whitespace-pre-line text-[14px] leading-[1.5] text-calm">{t.note}</p>}
        <p className={cn('mt-1 text-[13px]', when.late ? 'text-warning' : 'text-calm')}>{when.text}</p>
        <Wrong className="mt-1">{problem}</Wrong>
      </div>
      {t.type === 'interview' ? (spent ? <span className="text-[14px] text-calm">{spent}</span> : <Button size="sm" variant="secondary" loading={busy} onClick={() => interview.start({ assignmentId: t.id })}>Start</Button>)
        : t.type === 'test' ? <Button size="sm" variant="secondary" loading={busy} onClick={() => test.begin({ what: t.paper!, clock: clockOf(t.paper!) ?? undefined })}>Start</Button>
        : <LinkButton size="sm" variant="secondary" to={t.type === 'lesson' ? `/lessons/${encodeURIComponent(t.topicId ?? '')}` : `/practice${t.topicId ? `?topic=${encodeURIComponent(t.topicId)}` : ''}`}>{t.type === 'lesson' ? 'Read' : 'Practise'}</LinkButton>}
    </li>
  );
}
