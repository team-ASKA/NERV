/** The student's first page: KPI snapshot, today's visual plan, teacher notes, and quick cards. */
import { Link } from 'react-router';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  BrainCircuit,
  Building2,
  Check,
  FilePenLine,
  FileText,
  Megaphone,
  MessageSquare,
  Mic,
  PenLine,
  ShieldAlert,
  Sparkles,
  UserRound,
} from 'lucide-react';
import type { AssignmentForStudent, LearnHome } from '../../../shared/views';
import { api } from '../../api/client';
import { useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { LinkButton, PageTitle, Score, Section, Stage, Stale, Wrong, ago, day, due, kindOf, lower, pending, plural, sentence, textLink } from '../../components/parts';
import { IconTile, KpiCard, Pill, ROUND_META, SegmentedBar, StepTrack, VisualCard, type TrackStep } from '../../components/visual';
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
  const last = data.history.slice(-4).reverse();
  const spent = spentOf(data);
  const theme = data.topics.filter((t) => t.thisWeek);
  const strong = theme.filter((t) => t.standing === 'strong').length;
  const totalStrong = data.topics.filter((t) => t.standing === 'strong').length;
  const scored = data.history.filter((h) => h.percent !== null).map((h) => h.percent!);
  const recentAvg = scored.length ? Math.round(scored.slice(-5).reduce((s, n) => s + n, 0) / Math.min(5, scored.length)) : null;

  const seen = (id: string) => {
    home.set((d) => ({ ...d, announcements: d.announcements.map((a) => (a.id === id ? { ...a, read: true } : a)) }));
    api.post(`/announcements/${id}/read`).catch(() => undefined);
  };

  return (
    <>
      {/* At-a-glance KPI cards once the student has begun */}
      {data.history.length > 0 && (
        <div className="settle mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <KpiCard
            label="Recent average"
            value={recentAvg === null ? '—' : `${recentAvg}%`}
            badge="Last 5"
            tone="blue"
            spark={scored.length > 0 ? { kind: 'line', values: scored.slice(-10) } : undefined}
            progress={recentAvg !== null ? { value: recentAvg, max: 100, caption: `${recentAvg}% of 100` } : undefined}
          />
          <KpiCard
            label="Interviews"
            value={data.history.length}
            badge="Today"
            tone="violet"
            note={`${data.allowance.today} of ${data.allowance.perDay} used today`}
            progress={{ value: data.allowance.today, max: Math.max(1, data.allowance.perDay), caption: data.allowance.limit !== null ? `${data.allowance.total} of ${data.allowance.limit} in course` : 'Daily allowance' }}
          />
          <KpiCard
            label="Topics strong"
            value={`${totalStrong}/${data.topics.length}`}
            badge="Mastery"
            tone="emerald"
            note={data.mistakes > 0 ? `${plural(data.mistakes, 'mistake')} to revisit` : 'No open mistakes'}
            progress={{ value: totalStrong, max: Math.max(1, data.topics.length), caption: `${Math.round((totalStrong / Math.max(1, data.topics.length)) * 100)}% strong` }}
          />
          <KpiCard
            label="Streak"
            value={`${data.streak}d`}
            badge="Habit"
            tone="amber"
            note={data.streak > 0 ? 'Keep the chain going' : 'Practise today to start'}
            progress={{ value: Math.min(7, data.streak), max: 7, caption: `${Math.min(7, data.streak)} of 7 days this week` }}
          />
        </div>
      )}

      {data.history.length || data.active ? <Today data={data} /> : <First data={data} />}

      {(tasks.length > 0 || data.comments.length > 0 || news.length > 0) && (
        <Section title="From your teacher">
          <ul className="space-y-2.5">
            {news.map((a) => (
              <li key={a.id} className="flex gap-3.5 rounded-[14px] border border-[rgb(var(--edge-amber))] bg-[rgb(var(--tint-amber))]/40 p-4 shadow-[var(--lift)]">
                <IconTile icon={Megaphone} tone="amber" size="sm" className="!bg-surface" />
                <div className="min-w-0 flex-1">
                  <h3 className="text-[15px] font-semibold text-white">{a.title}</h3>
                  {a.body && <p className="mt-1 max-w-[62ch] whitespace-pre-line text-[14px] leading-[1.55] text-calm">{a.body}</p>}
                  <p className="mt-2 flex flex-wrap items-center gap-x-3 text-[12px] text-calm">{a.author} · {ago(a.at).toLowerCase()}<button type="button" onClick={() => seen(a.id)} aria-label={`Got it: ${a.title}`} className={cn(textLink, '!text-[12px]')}>Got it</button></p>
                </div>
              </li>
            ))}
            {data.comments.map((c) => (
              <li key={c.interviewId + c.at}>
                <Link to={`/reports/${c.interviewId}`} className="flex items-center gap-3.5 rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)] transition-colors hover:border-border-strong">
                  <IconTile icon={MessageSquare} tone="violet" size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-white">{c.author} wrote about your interview</span>
                    <span className="block text-[13px] text-calm">{ago(c.at)}</span>
                  </span>
                  <ArrowRight size={16} className="shrink-0 text-calm" aria-hidden />
                </Link>
              </li>
            ))}
            {tasks.map((t) => <Task key={t.id} task={t} spent={spent} />)}
          </ul>
        </Section>
      )}

      {/* Visual card grid: Worth another look */}
      {(data.history.length > 0 || data.mistakes > 0 || weak.length > 0) && (
        <Section title="Worth another look">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Link to="/training" className="block focus-visible:outline-none">
              <VisualCard
                tone="violet"
                art="training"
                badge="Knowledge map"
                badgeIcon={BrainCircuit}
                title="Training ground"
                detail="See what you know across every topic, with an AI coach to close gaps."
              />
            </Link>
            {data.mistakes > 0 && (
              <Link to="/practice?mode=mistakes" className="block focus-visible:outline-none">
                <VisualCard
                  tone="rose"
                  art="mistakes"
                  badge={plural(data.mistakes, 'question')}
                  badgeIcon={AlertTriangle}
                  title="Go over your mistakes"
                  detail="Retry questions where you scored 2 or less and lock in stronger answers."
                />
              </Link>
            )}
            {weak.map((t) => {
              const meta = ROUND_META[t.round];
              return (
                <Link key={t.id} to={`/practice?topic=${encodeURIComponent(t.id)}`} className="block focus-visible:outline-none">
                  <div className="flex h-full flex-col rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)] transition-colors hover:border-border-strong">
                    <div className="flex items-start justify-between gap-2">
                      <IconTile icon={t.safety ? ShieldAlert : meta.icon} tone={t.safety ? 'rose' : meta.tone} size="sm" />
                      <Pill tone={t.safety ? 'rose' : 'amber'}>{t.safety ? 'Safety' : t.standing === 'weak' ? 'Needs work' : 'Due'}</Pill>
                    </div>
                    <h3 className="mt-3 text-[15px] font-semibold leading-snug text-white">{sentence(t.name)}</h3>
                    <p className="mt-1 text-[13px] text-calm">{t.standing === 'weak' ? (t.safety ? 'Needs work, and it is about safety' : 'Needs work') : 'Due for revision'}</p>
                    <span className="mt-auto inline-flex items-center gap-1 pt-3 text-[13px] font-semibold text-white">Practise <ArrowRight size={14} aria-hidden /></span>
                  </div>
                </Link>
              );
            })}
          </div>
        </Section>
      )}

      {/* Visual card grid: Your course */}
      <Section title="Your course">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Link to="/course" className="block focus-visible:outline-none">
            <VisualCard
              tone="blue"
              art="course"
              badge={data.week ? `Week ${data.week.number}` : '13 weeks'}
              badgeIcon={BookOpen}
              title={data.week ? sentence(data.week.title) : 'The thirteen weeks'}
              detail={data.week && theme.length ? `${strong} of ${plural(theme.length, 'topic')} strong. Every lesson is here.` : 'A structured lesson for every topic.'}
              footer={theme.length > 0 ? <SegmentedBar value={strong} max={theme.length} segments={Math.min(8, theme.length)} tone="blue" label="This week's mastery" /> : undefined}
            />
          </Link>
          <Link to="/interviews#companies" className="block focus-visible:outline-none">
            <VisualCard
              tone="amber"
              art="companies"
              badge="Panels"
              badgeIcon={Building2}
              title="Company rooms"
              detail="How each shipping company chooses, and a panel interview in its style."
            />
          </Link>
          {data.history.length > 0 && !data.formFilled ? (
            <Link to="/form" className="block focus-visible:outline-none">
              <VisualCard
                tone="emerald"
                art="form"
                badge="3 minutes"
                badgeIcon={UserRound}
                title="Fill in your form"
                detail="The panel reads your marks, hobbies and family and asks about you."
              />
            </Link>
          ) : (
            <Link to="/test" className="block focus-visible:outline-none">
              <VisualCard
                tone="cyan"
                art="written"
                badge="IMU-CET"
                badgeIcon={FilePenLine}
                title="Written test"
                detail="Physics, maths, chemistry, English, GK and aptitude against the clock."
              />
            </Link>
          )}
        </div>
      </Section>

      {last.length > 0 && (
        <Section title="Your last reports" action={<Link to="/reports" className={textLink}>See all</Link>}>
          <ul className="space-y-2">
            {last.map((h) => (
              <li key={h.id}>
                <Link to={`/reports/${h.id}`} className="flex items-center gap-3.5 rounded-[12px] border border-border bg-surface px-4 py-3 shadow-[var(--lift)] transition-colors hover:border-border-strong">
                  <IconTile icon={FileText} tone={h.benchmark ? 'violet' : 'blue'} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-semibold text-white">{day(h.date)}</span>
                    {h.benchmark && <span className="block text-[12px] text-calm">Progress test</span>}
                  </span>
                  {h.percent !== null && (
                    <div className="hidden w-24 sm:block">
                      <SegmentedBar value={h.percent} max={100} segments={8} tone={h.percent >= 70 ? 'emerald' : h.percent >= 50 ? 'blue' : 'amber'} label={`Score on ${day(h.date)}`} />
                    </div>
                  )}
                  <Score of={{ percent: h.percent, report: 'ready' }} />
                </Link>
              </li>
            ))}
          </ul>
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
  short: string;
  title: string;
  detail: string;
  done: boolean;
  /** What to press. A step may be done more than once. */
  to?: string;
  press?: () => void;
  verb: string;
  icon: typeof BookOpen;
}

/** Steps in the order to do them: Ref 2 horizontal track + icon-badged step rows. */
function Steps({ steps, busy }: { steps: Step[]; busy: boolean }) {
  const now = steps.findIndex((s) => !s.done);
  const track: TrackStep[] = steps.map((s, i) => ({
    key: s.key,
    label: s.short,
    sublabel: s.done ? 'Done' : i === now ? 'Up next' : 'Waiting',
    state: s.done ? 'done' : i === now ? 'active' : 'todo',
  }));
  return (
    <>
      <StepTrack steps={track} className="mt-5 hidden sm:grid" />
      <ol className="mt-5 space-y-2.5">
        {steps.map((s, i) => {
          const isNow = i === now;
          const look = { variant: isNow ? 'primary' : 'secondary', className: 'shrink-0', size: 'sm' } as const;
          return (
            <li
              key={s.key}
              className={cn(
                'flex items-center gap-3.5 rounded-[12px] border p-3.5 transition-colors sm:gap-4',
                s.done
                  ? 'border-border bg-primary/40'
                  : isNow
                    ? 'border-[rgb(var(--edge-violet))] bg-[rgb(var(--tint-violet))]/45'
                    : 'border-border bg-surface',
              )}
            >
              <span className={cn('tnum flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border text-[14px] font-semibold', s.done ? 'border-[rgb(var(--edge-emerald))] bg-[rgb(var(--tint-emerald))] text-[rgb(var(--hue-emerald))]' : isNow ? 'border-transparent bg-accent text-accent-on' : 'border-border bg-primary text-calm')}>
                {s.done ? <><Check size={17} strokeWidth={2.5} aria-hidden /><span className="sr-only">Done</span></> : <s.icon size={17} strokeWidth={1.9} aria-hidden />}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn('block text-[15px] font-semibold', s.done ? 'text-calm' : 'text-white')}>{s.title}</span>
                <span className="block text-[13px] leading-[1.45] text-calm">{s.detail}</span>
              </span>
              {s.to ? <LinkButton {...look} to={s.to} aria-label={`${s.verb}: ${s.title}`}>{s.verb}</LinkButton>
                : s.press ? <Button {...look} disabled={busy} aria-label={`${s.verb}: ${s.title}`} onClick={s.press}>{s.verb}</Button> : null}
            </li>
          );
        })}
      </ol>
    </>
  );
}

const title = 'font-montserrat text-[22px] font-bold tracking-[-0.02em] sm:text-[25px]';
const note = 'mt-1.5 max-w-[56ch] text-[14px] leading-[1.55] text-calm';

/** Before the first interview: what this is, and three short steps into it. */
function First({ data }: { data: LearnHome }) {
  const { start, busy, problem } = useStart();
  const drill = data.kinds.find((k) => k.kind === 'drill')!;
  return (
    <Stage className="mt-6">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone="violet" icon={Sparkles}>Welcome</Pill>
        <span className="text-[12px] text-calm">3 quick steps</span>
      </div>
      <h2 className={cn(title, 'mt-2')}>Start here</h2>
      <p className={note}>NERV interviews you aloud, as a company would, and then shows you how to answer better. Three short steps, and you know how it works.</p>
      <Steps
        busy={busy}
        steps={[
          { key: 'try', short: 'First answer', icon: PenLine, title: 'Answer one question', detail: 'Speak or type. It also tests your microphone. 2 minutes', done: data.practiceDone > 0, to: '/practice', verb: data.practiceDone > 0 ? 'Again' : 'Try it' },
          { key: 'form', short: 'Your form', icon: UserRound, title: 'Tell the panel about you', detail: 'Your marks, hobbies and family, as on a real form. 3 minutes', done: data.formFilled, to: '/form', verb: data.formFilled ? 'Look' : 'Fill in' },
          { key: 'interview', short: 'First mock', icon: Mic, title: 'Do your first interview', detail: `${drill.questions} questions, about ${drill.minutes} minutes. Nobody expects you to be good yet`, done: false, press: () => start({ kind: 'drill' }), verb: 'Start' },
        ]}
      />
      <Wrong className="mt-2">{problem}</Wrong>
      <p className="mt-4 border-t border-border pt-3.5 text-[13px] text-calm">Microphone trouble, or a question? <Link to="/help" className="font-medium text-white underline underline-offset-4">Open Help</Link></p>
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
        <Pill tone="amber" icon={Mic}>In progress</Pill>
        <h2 className={cn(title, 'mt-2')}>You have an interview open</h2>
        <p className={note}>{kindOf(active.plan.kind, active.plan.company)}, started {ago(active.startedAt).toLowerCase()}. Your answers so far are saved.</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <LinkButton to={`/interviews/${active.id}`} size="lg" rightIcon={<ArrowRight size={16} aria-hidden />}>Carry on</LinkButton>
          <Button size="lg" variant="ghost" loading={busy} onClick={() => start({ replace: true })}>End it and start a new one</Button>
        </div>
        <Wrong className="mt-4">{problem}</Wrong>
      </Stage>
    );
  }
  const steps: Step[] = [
    ...(t.lesson ? [{ key: 'lesson', short: 'Lesson', icon: BookOpen, title: `Read: ${lower(t.lesson.name)}`, detail: 'One short lesson, about 3 minutes', done: t.lesson.read, to: `/lessons/${encodeURIComponent(t.lesson.id)}`, verb: 'Read' }] : []),
    { key: 'practice', short: 'Practice', icon: PenLine, title: `Answer ${t.practice.of} practice questions`, detail: t.practice.done ? `${t.practice.done} done today` : 'Marked at once, on what you need most', done: t.practice.done >= t.practice.of, to: '/practice', verb: 'Practise' },
    ...(t.written ? [{
      key: 'written', short: 'Written test', icon: FilePenLine, title: `Answer ${t.written.of} written-test questions`, detail: [t.written.topic && `This week: ${lower(t.written.topic.name)}`, t.written.done > 0 && `${t.written.done} done today`].filter(Boolean).join('. ') || 'Go back to what is weak',
      done: t.written.done >= t.written.of, to: t.written.topic ? `/test/topics/${t.written.topic.id}` : '/test', verb: 'Open',
    }] : []),
    {
      key: 'interview', short: 'Interview', icon: Mic, title: kind.label, done: a.today > 0, verb: 'Start',
      detail: spent ? (spent === 'Tomorrow' ? 'The next one opens tomorrow' : 'Every interview in your course is done') : `${kind.questions} questions aloud, about ${kind.minutes} minutes${data.week?.benchmark && kind.kind === 'mock' ? '. This is a progress test' : ''}`,
      ...(spent ? {} : { press: () => start({ kind: kind.kind }) }),
    },
  ];
  const done = steps.filter((s) => s.done).length;
  return (
    <Stage className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h2 className={title}>{done === steps.length ? 'Today is done' : 'Your plan for today'}</h2>
          {done === steps.length && <p className={note}>Good work. Rest, or carry on if you like.</p>}
        </div>
        <Pill tone={done === steps.length ? 'emerald' : 'violet'}>{done} of {steps.length} done</Pill>
      </div>
      <Steps steps={steps} busy={busy} />
      <Wrong className="mt-2">{problem}</Wrong>
      <p className="tnum mt-4 border-t border-border pt-3.5 text-[13px] text-calm">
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
  const icon = t.type === 'interview' ? Mic : t.type === 'test' ? FilePenLine : t.type === 'lesson' ? BookOpen : PenLine;
  return (
    <li className="flex flex-wrap items-center gap-3.5 rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]">
      <IconTile icon={icon} tone={when.late ? 'amber' : 'blue'} size="sm" />
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-[15px] font-semibold text-white">{t.title || what}</p>
        {t.title && t.title !== what && <p className="text-[13px] text-calm">{what}</p>}
        {t.note && <p className="mt-1 max-w-[60ch] whitespace-pre-line text-[13px] leading-[1.5] text-calm">{t.note}</p>}
        <p className="mt-1.5"><Pill tone={when.late ? 'amber' : 'slate'}>{when.text}</Pill></p>
        <Wrong className="mt-1">{problem}</Wrong>
      </div>
      {t.type === 'interview' ? (spent ? <Pill tone="slate">{spent}</Pill> : <Button size="sm" variant="secondary" loading={busy} onClick={() => interview.start({ assignmentId: t.id })}>Start</Button>)
        : t.type === 'test' ? <Button size="sm" variant="secondary" loading={busy} onClick={() => test.begin({ what: t.paper!, clock: clockOf(t.paper!) ?? undefined })}>Start</Button>
        : <LinkButton size="sm" variant="secondary" to={t.type === 'lesson' ? `/lessons/${encodeURIComponent(t.topicId ?? '')}` : `/practice${t.topicId ? `?topic=${encodeURIComponent(t.topicId)}` : ''}`}>{t.type === 'lesson' ? 'Read' : 'Practise'}</LinkButton>}
    </li>
  );
}
