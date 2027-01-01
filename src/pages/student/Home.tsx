/** The student's first page: visual-first snapshot, compact mission grid, live tests, and quick visual cards. */
import { Link } from 'react-router';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  BrainCircuit,
  Building2,
  Calendar,
  Check,
  Clock,
  FilePenLine,
  Flame,
  Library,
  Megaphone,
  MessageSquare,
  Mic,
  ShieldAlert,
  Sparkles,
  UserRound,
} from 'lucide-react';
import type { AssignmentForStudent, LearnHome, StudentCustomTest } from '../../../shared/views';
import { api } from '../../api/client';
import { useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { LinkButton, Score, Section, Stage, Stale, Wrong, ago, day, due, kindOf, lower, pending, plural, sentence, textLink } from '../../components/parts';
import { ArtIcon, DayDots, IconTile, Pill, ROUND_META, RadialRing, SegmentedBar, SparkLine, VisualCard, type ArtKind, type Tone } from '../../components/visual';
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
      <div className="settle flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-montserrat text-[30px] font-bold leading-[1.12] tracking-[-0.03em] text-white sm:text-[36px]">
            {first ? <>Hello, <span className="font-cursive text-[1.22em] font-semibold tracking-normal">{first}.</span></> : 'Hello.'}
          </h1>
          {data && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {week ? (
                <Link to="/course" className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-[12.5px] font-medium text-white shadow-sm transition-colors hover:border-border-strong">
                  <span className="tnum font-semibold text-[rgb(var(--hue-blue))]">W{week.number}/{week.of}</span>
                  <span className="h-3 w-px bg-border" aria-hidden />
                  <span className="max-w-[260px] truncate text-calm sm:max-w-[360px]">{sentence(week.title)}</span>
                </Link>
              ) : me?.batch && Date.parse(me.batch.startsOn) > Date.now() ? (
                <Pill tone="blue" icon={Clock}>Starts {day(me.batch.startsOn)}</Pill>
              ) : null}
              {data.streak > 0 && <Pill tone="amber" icon={Flame} className="tnum">{data.streak}d streak</Pill>}
              {data.resourcesCount > 0 && (
                <Link to="/course#library">
                  <Pill tone="cyan" icon={Library} className="tnum hover:brightness-110">{plural(data.resourcesCount, 'resource')}</Pill>
                </Link>
              )}
            </div>
          )}
        </div>
        {data && week && (
          <div className="hidden w-36 sm:block">
            <div className="tnum mb-1 flex justify-between text-[11px] font-medium text-calm">
              <span>Course</span>
              <span>{Math.round((week.number / Math.max(1, week.of)) * 100)}%</span>
            </div>
            <SegmentedBar value={week.number} max={week.of} segments={Math.min(13, week.of)} tone="blue" label="Course progress" />
          </div>
        )}
      </div>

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
      {/* Visual KPI strip: radial gauges, sparkline, allowance dots, habit squares */}
      {data.history.length > 0 && (
        <div className="settle mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="flex flex-col justify-between rounded-[16px] border border-border bg-surface p-4 shadow-[var(--lift)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-calm">Average</span>
              <RadialRing value={recentAvg ?? 0} max={100} size={46} stroke={5} tone="blue" center={recentAvg === null ? '—' : `${recentAvg}%`} label="Recent average" />
            </div>
            <div className="mt-3">
              <SparkLine values={scored.slice(-10)} tone="blue" className="h-6" />
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-[16px] border border-border bg-surface p-4 shadow-[var(--lift)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-calm">Interviews</span>
              <ArtIcon kind="round" size="md" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="tnum font-montserrat text-[28px] font-bold leading-none text-white">{data.history.length}</span>
              <span className="tnum text-[12px] text-calm">{data.allowance.today}/{data.allowance.perDay} today</span>
            </div>
            <div className="mt-3">
              <SegmentedBar value={data.allowance.today} max={Math.max(1, data.allowance.perDay)} segments={Math.min(8, Math.max(2, data.allowance.perDay))} tone="violet" label="Today's interviews" />
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-[16px] border border-border bg-surface p-4 shadow-[var(--lift)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-calm">Mastery</span>
              <RadialRing value={totalStrong} max={Math.max(1, data.topics.length)} size={46} stroke={5} tone="emerald" center={`${Math.round((totalStrong / Math.max(1, data.topics.length)) * 100)}%`} label="Topics mastered" />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1">
              <span className="tnum shrink-0 text-[13px] font-semibold text-white">{totalStrong}/{data.topics.length}</span>
              {data.mistakes > 0 && (
                <Link to="/practice?mode=mistakes" className="tnum inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[rgb(var(--tint-rose))] px-2 py-0.5 text-[11px] font-semibold text-[rgb(var(--hue-rose))]">
                  {data.mistakes} to fix
                </Link>
              )}
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-[16px] border border-border bg-surface p-4 shadow-[var(--lift)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-calm">Streak</span>
              <ArtIcon kind="streak" size="md" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="tnum font-montserrat text-[28px] font-bold leading-none text-white">{data.streak}d</span>
            </div>
            <div className="mt-3">
              <DayDots count={Math.min(7, data.streak)} total={7} tone="amber" label="7-day streak" />
            </div>
          </div>
        </div>
      )}

      {data.history.length || data.active ? <Today data={data} /> : <First data={data} />}

      {/* Live tests conducted by teachers */}
      {data.liveTests.length > 0 && (
        <Section title="Live tests" action={<Link to="/test" className={textLink}>All tests</Link>}>
          <div className="grid gap-3 sm:grid-cols-2">
            {data.liveTests.map((t) => <LiveTestCard key={t.id} test={t} />)}
          </div>
        </Section>
      )}

      {(tasks.length > 0 || data.comments.length > 0 || news.length > 0) && (
        <Section title="From your teacher">
          <ul className="space-y-2.5">
            {news.map((a) => (
              <li key={a.id} className="flex gap-3.5 rounded-[14px] border border-[rgb(var(--edge-amber))] bg-[rgb(var(--tint-amber))]/40 p-4 shadow-[var(--lift)]">
                <IconTile icon={Megaphone} tone="amber" size="sm" className="!bg-surface" />
                <div className="min-w-0 flex-1">
                  <h3 className="text-[15px] font-semibold text-white">{a.title}</h3>
                  {a.body && <p className="mt-1 max-w-[62ch] whitespace-pre-line text-[13.5px] leading-[1.5] text-calm">{a.body}</p>}
                  <p className="mt-2 flex flex-wrap items-center gap-x-3 text-[12px] text-calm">{a.author} · {ago(a.at).toLowerCase()}<button type="button" onClick={() => seen(a.id)} aria-label={`Got it: ${a.title}`} className={cn(textLink, '!text-[12px]')}>Got it</button></p>
                </div>
              </li>
            ))}
            {data.comments.map((c) => (
              <li key={c.interviewId + c.at}>
                <Link to={`/reports/${c.interviewId}`} className="flex items-center gap-3.5 rounded-[14px] border border-border bg-surface p-3.5 shadow-[var(--lift)] transition-colors hover:border-border-strong">
                  <IconTile icon={MessageSquare} tone="violet" size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14.5px] font-semibold text-white">{c.author} left feedback</span>
                    <span className="block text-[12px] text-calm">{ago(c.at)}</span>
                  </span>
                  <ArrowRight size={16} className="shrink-0 text-calm" aria-hidden />
                </Link>
              </li>
            ))}
            {tasks.map((t) => <Task key={t.id} task={t} spent={spent} />)}
          </ul>
        </Section>
      )}

      {/* Visual card grid: Focus */}
      {(data.history.length > 0 || data.mistakes > 0 || weak.length > 0) && (
        <Section title="Focus">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Link to="/training" className="block focus-visible:outline-none">
              <VisualCard
                tone="violet"
                art="training"
                badge="AI Coach"
                badgeIcon={BrainCircuit}
                title="Training ground"
                detail="Knowledge map & gap drills"
              />
            </Link>
            {data.mistakes > 0 && (
              <Link to="/practice?mode=mistakes" className="block focus-visible:outline-none">
                <VisualCard
                  tone="rose"
                  art="mistakes"
                  badge={`${data.mistakes} open`}
                  badgeIcon={AlertTriangle}
                  title="Fix mistakes"
                  detail="Retry low-scored answers"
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
                      <Pill tone={t.safety ? 'rose' : 'amber'}>{t.safety ? 'Safety' : t.standing === 'weak' ? 'Weak' : 'Due'}</Pill>
                    </div>
                    <h3 className="mt-3 text-[15px] font-semibold leading-snug text-white">{sentence(t.name)}</h3>
                    <span className="mt-auto inline-flex items-center gap-1 pt-3 text-[12.5px] font-semibold text-white">Practise <ArrowRight size={13} aria-hidden /></span>
                  </div>
                </Link>
              );
            })}
          </div>
        </Section>
      )}

      {/* Visual card grid: Explore */}
      <Section title="Explore">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link to="/course" className="block focus-visible:outline-none">
            <VisualCard
              tone="blue"
              art="course"
              badge={data.week ? `W${data.week.number}` : '13 weeks'}
              badgeIcon={BookOpen}
              title={data.week ? sentence(data.week.title) : 'Course & Library'}
              detail={data.resourcesCount > 0 ? `${data.resourcesCount} PDFs, notes & DPPs` : 'Lessons, notes & DPPs'}
              footer={theme.length > 0 ? <SegmentedBar value={strong} max={theme.length} segments={Math.min(8, theme.length)} tone="blue" label="This week's mastery" /> : undefined}
            />
          </Link>
          <Link to="/interviews#companies" className="block focus-visible:outline-none">
            <VisualCard
              tone="amber"
              art="companies"
              badge="23 panels"
              badgeIcon={Building2}
              title="Company rooms"
              detail="Sponsorship panel mocks"
            />
          </Link>
          <Link to="/drives" className="block focus-visible:outline-none">
            <VisualCard
              tone="emerald"
              art="drives"
              badge="Intakes"
              badgeIcon={Calendar}
              title="Sponsorship drives"
              detail="Deadlines & form tracker"
            />
          </Link>
          {data.history.length > 0 && !data.formFilled ? (
            <Link to="/form" className="block focus-visible:outline-none">
              <VisualCard
                tone="violet"
                art="form"
                badge="3 min"
                badgeIcon={UserRound}
                title="Candidate form"
                detail="Marks, hobbies & background"
              />
            </Link>
          ) : (
            <Link to="/test" className="block focus-visible:outline-none">
              <VisualCard
                tone="cyan"
                art="written"
                badge="CET · 16PF"
                badgeIcon={FilePenLine}
                title="Written & 16PF"
                detail="Papers, 16PF & essays"
              />
            </Link>
          )}
        </div>
      </Section>

      {last.length > 0 && (
        <Section title="Recent reports" action={<Link to="/reports" className={textLink}>See all</Link>}>
          <ul className="space-y-2">
            {last.map((h) => (
              <li key={h.id}>
                <Link to={`/reports/${h.id}`} className="flex items-center gap-3.5 rounded-[12px] border border-border bg-surface px-4 py-3 shadow-[var(--lift)] transition-colors hover:border-border-strong">
                  <IconTile art="reports" size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-semibold text-white">{day(h.date)}</span>
                    {h.benchmark && <Pill tone="violet" className="mt-0.5">Benchmark</Pill>}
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

function LiveTestCard({ test: t }: { test: StudentCustomTest }) {
  const done = Boolean(t.attempt?.finishedAt);
  const running = Boolean(t.attempt && !t.attempt.finishedAt);
  return (
    <Link
      to={`/test/custom/${t.id}`}
      className={cn(
        'group flex items-center gap-3.5 rounded-[15px] border bg-surface p-4 shadow-[var(--lift)] transition-colors hover:border-border-strong',
        done ? 'border-border' : 'border-[rgb(var(--edge-emerald))]',
      )}
    >
      {done && t.attempt?.percent !== null && t.attempt?.percent !== undefined ? (
        <RadialRing value={t.attempt.percent} max={100} size={46} stroke={5} tone={t.attempt.percent >= 70 ? 'emerald' : t.attempt.percent >= 45 ? 'blue' : 'amber'} center={`${t.attempt.percent}%`} label={t.title} />
      ) : (
        <IconTile art="bank" size="lg" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {done ? <Pill tone="slate" icon={Check}>Done</Pill> : running ? <Pill tone="amber" icon={Clock}>In progress</Pill> : <Pill tone="emerald">Live</Pill>}
          <span className="tnum text-[12px] text-calm">{t.questionCount} Qs · {t.minutes}m</span>
        </div>
        <h3 className="mt-1.5 truncate text-[15px] font-semibold text-white">{t.title}</h3>
      </div>
      <ArrowRight size={17} className="shrink-0 text-calm transition-transform group-hover:translate-x-0.5 group-hover:text-white" aria-hidden />
    </Link>
  );
}

/** Why no interview can be started now, or null. */
function spentOf({ allowance: a }: LearnHome): string | null {
  return a.limit !== null && a.total >= a.limit ? 'Course limit' : a.today >= a.perDay ? 'Done today' : null;
}

interface Mission {
  key: string;
  label: string;
  topic?: string;
  chip: string;
  tone: Tone;
  done: boolean;
  to?: string;
  press?: () => void;
  verb: string;
  art: ArtKind;
}

/** Compact 2x2 visual mission tiles with sculpted NERV icons and crisp state cues. */
function MissionGrid({ items, busy }: { items: Mission[]; busy: boolean }) {
  const nextIdx = items.findIndex((s) => !s.done);
  return (
    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
      {items.map((m, i) => {
        const isNext = i === nextIdx;
        return (
          <div
            key={m.key}
            className={cn(
              'flex min-w-0 items-center gap-3 overflow-hidden rounded-[14px] border p-3 transition-all sm:gap-3.5 sm:p-3.5',
              m.done
                ? 'border-border bg-primary/40 opacity-85'
                : isNext
                  ? 'border-accent/45 bg-[rgb(var(--tint-violet))]/35 shadow-sm'
                  : 'border-border bg-surface hover:border-border-strong',
            )}
          >
            {m.done ? (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[rgb(var(--edge-emerald))] bg-[rgb(var(--tint-emerald))] text-[rgb(var(--hue-emerald))]" aria-hidden>
                <Check size={19} strokeWidth={2.5} />
              </span>
            ) : (
              <IconTile art={m.art} size="lg" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <span className={cn('truncate text-[14.5px] font-semibold', m.done ? 'text-calm line-through decoration-calm/50' : 'text-white')}>{m.label}</span>
              </div>
              <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                <span className="tnum shrink-0 whitespace-nowrap text-[12px] font-medium text-calm">{m.chip}</span>
                {m.topic && <span className="min-w-0 truncate text-[12px] text-calm-faint">· {m.topic}</span>}
              </div>
            </div>
            {m.to ? (
              <LinkButton size="sm" variant={isNext ? 'primary' : 'secondary'} className="shrink-0" to={m.to} aria-label={`${m.verb}: ${m.label}`}>{m.verb}</LinkButton>
            ) : m.press ? (
              <Button size="sm" variant={isNext ? 'primary' : 'secondary'} className="shrink-0" disabled={busy} aria-label={`${m.verb}: ${m.label}`} onClick={m.press}>{m.verb}</Button>
            ) : (
              <Pill tone="slate">{m.verb}</Pill>
            )}
          </div>
        );
      })}
    </div>
  );
}

const title = 'font-montserrat text-[20px] font-bold tracking-[-0.02em] sm:text-[22px]';

/** Before the first interview: 3 visual onboarding tiles. */
function First({ data }: { data: LearnHome }) {
  const { start, busy, problem } = useStart();
  const drill = data.kinds.find((k) => k.kind === 'drill')!;
  const items: Mission[] = [
    { key: 'try', label: 'Try one question', chip: '2 min · Mic check', tone: 'blue', art: 'drill', done: data.practiceDone > 0, to: '/practice', verb: data.practiceDone > 0 ? 'Again' : 'Try' },
    { key: 'form', label: 'Candidate form', chip: '3 min', tone: 'emerald', art: 'form', done: data.formFilled, to: '/form', verb: data.formFilled ? 'View' : 'Fill' },
    { key: 'interview', label: 'First mock interview', chip: `${drill.questions} Qs · ${drill.minutes}m`, tone: 'violet', art: 'round', done: false, press: () => start({ kind: 'drill' }), verb: 'Start' },
  ];
  return (
    <Stage className="mt-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Pill tone="violet" icon={Sparkles}>Start here</Pill>
          <span className="tnum text-[12.5px] text-calm">{items.filter((x) => x.done).length}/{items.length}</span>
        </div>
        <Link to="/help" className={cn(textLink, '!text-[12.5px]')}>Mic test & Help</Link>
      </div>
      <MissionGrid items={items} busy={busy} />
      <Wrong className="mt-2">{problem}</Wrong>
    </Stage>
  );
}

/** Today's visual mission board. */
function Today({ data }: { data: LearnHome }) {
  const { start, busy, problem } = useStart();
  const { allowance: a, active, today: t } = data;
  const spent = spentOf(data);
  const kind = data.kinds.find((k) => k.kind === data.next.kind) ?? data.kinds[0]!;
  if (active) {
    return (
      <Stage className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Pill tone="amber" icon={Mic}>In progress</Pill>
            <h2 className={cn(title, 'mt-2')}>{kindOf(active.plan.kind, active.plan.company)}</h2>
            <p className="mt-1 text-[13px] text-calm">Started {ago(active.startedAt).toLowerCase()} · Progress saved</p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <LinkButton to={`/interviews/${active.id}`} size="lg" rightIcon={<ArrowRight size={16} aria-hidden />}>Resume</LinkButton>
            <Button size="lg" variant="ghost" loading={busy} onClick={() => start({ replace: true })}>Restart</Button>
          </div>
        </div>
        <Wrong className="mt-3">{problem}</Wrong>
      </Stage>
    );
  }
  const items: Mission[] = [
    ...(t.lesson ? [{
      key: 'lesson', label: sentence(t.lesson.name), chip: t.lesson.read ? 'Done' : '3 min read', tone: 'blue' as Tone, art: 'course' as ArtKind,
      done: t.lesson.read, to: `/lessons/${encodeURIComponent(t.lesson.id)}`, verb: t.lesson.read ? 'Re-read' : 'Read',
    }] : []),
    {
      key: 'practice', label: 'Practice drill', chip: `${t.practice.done}/${t.practice.of} Qs`, tone: 'emerald', art: 'drill',
      done: t.practice.done >= t.practice.of, to: '/practice', verb: 'Go',
    },
    ...(t.written ? [{
      key: 'written', label: 'Written test', topic: t.written.topic ? lower(t.written.topic.name) : undefined, chip: `${t.written.done}/${t.written.of} Qs`, tone: 'cyan' as Tone, art: 'written' as ArtKind,
      done: t.written.done >= t.written.of, to: t.written.topic ? `/test/topics/${t.written.topic.id}` : '/test', verb: 'Open',
    }] : []),
    {
      key: 'interview', label: kind.label, chip: a.today > 0 ? `${a.today}/${a.perDay} today` : `${kind.questions} Qs · ${kind.minutes}m`, tone: 'violet', art: 'round',
      done: a.today > 0, verb: spent ?? 'Start',
      ...(spent ? {} : { press: () => start({ kind: kind.kind }) }),
    },
  ];
  const done = items.filter((s) => s.done).length;
  return (
    <Stage className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className={title}>{done === items.length ? 'Today complete' : 'Today'}</h2>
          <Pill tone={done === items.length ? 'emerald' : 'violet'} className="tnum">{done}/{items.length}</Pill>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden w-28 sm:block">
            <SegmentedBar value={done} max={Math.max(1, items.length)} segments={items.length} tone={done === items.length ? 'emerald' : 'violet'} label="Today's plan" />
          </div>
          <Link to="/interviews" className={cn(textLink, '!text-[12.5px]')}>All interviews</Link>
        </div>
      </div>
      <MissionGrid items={items} busy={busy} />
      <Wrong className="mt-2">{problem}</Wrong>
    </Stage>
  );
}

/** Teacher-assigned task row. */
function Task({ task: t, spent }: { task: AssignmentForStudent; spent: string | null }) {
  const interview = useStart();
  const test = useBegin();
  const busy = interview.busy || test.busy;
  const problem = interview.problem ?? test.problem;
  const when = due(t.dueOn);
  const topic = t.topic ? sentence(t.topic) : null;
  const what =
    t.type === 'interview' ? `${kindOf(t.kind, t.company)}${topic ? ` · ${lower(topic)}` : ''}`
    : t.type === 'test' ? sizeWords(t.paper ?? '')
    : t.type === 'lesson' ? `Lesson · ${lower(topic ?? '')}`
    : `${plural(t.amount ?? 1, 'answer')}${t.soFar > 0 ? ` (${t.soFar} done)` : ''}`;
  const art: ArtKind = t.type === 'interview' ? 'round' : t.type === 'test' ? 'written' : t.type === 'lesson' ? 'course' : 'drill';
  return (
    <li className="flex flex-wrap items-center gap-3.5 rounded-[14px] border border-border bg-surface p-3.5 shadow-[var(--lift)]">
      <IconTile art={art} size="md" />
      <div className="min-w-0 flex-1 basis-56">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[14.5px] font-semibold text-white">{t.title || what}</p>
          <Pill tone={when.late ? 'amber' : 'slate'}>{when.text}</Pill>
        </div>
        {t.note && <p className="mt-1 max-w-[60ch] whitespace-pre-line text-[13px] text-calm">{t.note}</p>}
        <Wrong className="mt-1">{problem}</Wrong>
      </div>
      {t.type === 'interview' ? (spent ? <Pill tone="slate">{spent}</Pill> : <Button size="sm" variant="secondary" loading={busy} onClick={() => interview.start({ assignmentId: t.id })}>Start</Button>)
        : t.type === 'test' ? <Button size="sm" variant="secondary" loading={busy} onClick={() => test.begin({ what: t.paper!, clock: clockOf(t.paper!) ?? undefined })}>Start</Button>
        : <LinkButton size="sm" variant="secondary" to={t.type === 'lesson' ? `/lessons/${encodeURIComponent(t.topicId ?? '')}` : `/practice${t.topicId ? `?topic=${encodeURIComponent(t.topicId)}` : ''}`}>{t.type === 'lesson' ? 'Read' : 'Go'}</LinkButton>}
    </li>
  );
}
