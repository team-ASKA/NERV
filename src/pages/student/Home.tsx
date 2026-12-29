/** The student's first page: the next interview, what the teacher asked for, and what to practise. */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import type { CourseKind } from '../../../shared/learning';
import type { AssignmentForStudent, LearnHome } from '../../../shared/views';
import { api } from '../../api/client';
import { useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { LinkButton, PageTitle, Quiet, Rows, Score, Section, Stage, Stale, Wrong, ago, day, due, kindOf, lower, pending, plural, sentence, textLink } from '../../components/parts';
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
      <PageTitle note={data && (week ? `Week ${week.number} of ${week.of}: ${lower(week.title)}.${data.streak > 1 ? ` You have practised ${data.streak} days in a row.` : ''}` : me?.batch && Date.parse(me.batch.startsOn) > Date.now() ? `Your course starts on ${day(me.batch.startsOn)}. You can practise until then.` : 'Each interview is built from what you still need to work on.')}>
        {first ? <>Hello, <span className="font-cursive text-[1.25em] font-semibold tracking-normal">{first}.</span></> : 'Hello.'}
      </PageTitle>
      {pending(home) ?? <Content data={data!} home={home} />}
      <Stale problem={data ? home.problem : null} />
    </Shell>
  );
}

function Content({ data, home }: { data: LearnHome; home: ReturnType<typeof useApi<LearnHome>> }) {
  const news = data.announcements.filter((a) => !a.read);
  const tasks = data.assignments;
  const weak = data.topics.filter((t) => t.due || t.standing === 'weak').sort((a, b) => Number(b.safety) - Number(a.safety)).slice(0, 4);
  const last = data.history.slice(-3).reverse();
  const { allowance: a } = data;
  const spent = a.limit !== null && a.total >= a.limit ? 'No interviews left' : a.today >= a.perDay ? 'Tomorrow' : null;
  const seen = (id: string) => {
    home.set((d) => ({ ...d, announcements: d.announcements.map((a) => (a.id === id ? { ...a, read: true } : a)) }));
    api.post(`/announcements/${id}/read`).catch(() => undefined);
  };
  return (
    <>
      {news.map((a) => (
        <article key={a.id} className="settle mt-5 border-l-2 border-white/60 pl-4">
          <h2 className="text-[15px] font-semibold">{a.title}</h2>
          {a.body && <p className="mt-1 max-w-[62ch] whitespace-pre-line text-[14px] leading-[1.55] text-calm">{a.body}</p>}
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 text-[13px] text-calm-faint">{a.author}, {ago(a.at).toLowerCase()}<button type="button" onClick={() => seen(a.id)} className={textLink}>Got it</button></p>
        </article>
      ))}
      <Next data={data} />

      {(tasks.length > 0 || data.comments.length > 0) && (
        <Section title="From your teacher">
          <Rows>
            {data.comments.map((c) => <Go key={c.interviewId + c.at} to={`/reports/${c.interviewId}`} title={`${c.author} wrote about your interview`} detail={ago(c.at)} />)}
            {tasks.map((t) => <Task key={t.id} task={t} spent={spent} />)}
          </Rows>
        </Section>
      )}

      <Section title="Practise now" action={<Link to="/practice" className={textLink}>Open practice</Link>}>
        <Rows>
          {data.mistakes > 0 && <Go to="/practice?mode=mistakes" title="Go over your mistakes" detail={`${plural(data.mistakes, 'question')} you scored 2 or less on`} />}
          {weak.map((t) => <Go key={t.id} to={`/practice?topic=${encodeURIComponent(t.id)}`} title={sentence(t.name)} detail={t.standing === 'weak' ? (t.safety ? 'Needs work, and it is about safety' : 'Needs work') : 'Due for revision'} />)}
          <Go to="/test" title="The written test" detail="IMU-CET and company tests: this week’s topics, and papers against the clock" />
          {!weak.length && !data.mistakes && <Go to="/practice" title="Answer one question" detail="Marked straight away, with a better answer to learn from" />}
        </Rows>
      </Section>

      <Section title="Your last reports" action={last.length > 0 && <Link to="/reports" className={textLink}>See all</Link>}>
        {last.length ? (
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
        ) : <Quiet>Your first report appears here after your first interview.</Quiet>}
      </Section>
    </>
  );
}

function Next({ data }: { data: LearnHome }) {
  const [picked, setPicked] = useState<CourseKind | null>(null);
  const { start, busy, problem } = useStart();
  const kind = data.kinds.find((k) => k.kind === (picked ?? data.next.kind)) ?? data.kinds[0]!;
  const { allowance: a, active } = data;
  const left = Math.max(0, a.perDay - a.today);
  const finished = a.limit !== null && a.total >= a.limit;
  const head = (text: string, note: ReactNode) => (
    <>
      <h2 className="font-montserrat text-[24px] font-bold tracking-[-0.02em] sm:text-[26px]">{text}</h2>
      <p className="mt-2 max-w-[56ch] text-[15px] leading-[1.55] text-calm">{note}</p>
    </>
  );
  return (
    <Stage className="mt-6">
      {active ? (
        <>
          {head('You have an interview open', `${kindOf(active.plan.kind, active.plan.company)}, started ${ago(active.startedAt).toLowerCase()}. Your answers so far are saved.`)}
          <div className="mt-6 flex flex-wrap gap-3">
            <LinkButton to={`/interviews/${active.id}`} size="lg" rightIcon={<ArrowRight size={16} aria-hidden />}>Carry on</LinkButton>
            <Button size="lg" variant="ghost" loading={busy} onClick={() => start({ replace: true })}>End it and start a new one</Button>
          </div>
        </>
      ) : finished || left === 0 ? (
        <>
          {finished ? head('You have finished your interviews', 'Every interview in your course is done. Practice stays open.') : head('Done for today', 'Practise single questions now, and come back tomorrow for the next interview.')}
          <LinkButton to="/practice" size="lg" className="mt-6" rightIcon={<ArrowRight size={16} aria-hidden />}>Practise questions</LinkButton>
        </>
      ) : (
        <>
          {head(kind.label, `${kind.questions} questions in about ${kind.minutes} minutes, spoken aloud.${data.week?.benchmark && kind.kind === 'mock' ? ' This is a progress test: the same topics come back later, so you can compare.' : ''}${kind.kind === 'panel' ? ' Three people at one table, in the style of one company. You get the next one you have not met, or you choose.' : ''}`)}
          <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Kind of interview">
            {data.kinds.map((k) => (
              <button key={k.kind} type="button" aria-pressed={k.kind === kind.kind} onClick={() => setPicked(k.kind)} className={cn('rounded-lg border px-3.5 py-2 text-[14px] font-medium transition-colors', k.kind === kind.kind ? 'border-white/60 bg-white/10 text-white' : 'border-border text-calm hover:border-border-strong hover:text-white')}>
                {k.label}{k.kind === data.next.kind && <span className="font-normal text-calm"> (next)</span>}
              </button>
            ))}
          </div>
          <Button className="mt-6" size="lg" loading={busy} rightIcon={<ArrowRight size={16} aria-hidden />} onClick={() => start({ kind: kind.kind })}>Start interview</Button>
          {kind.kind === 'panel' && <LinkButton size="lg" variant="ghost" className="ml-2 mt-6" to="/rooms">Choose the company</LinkButton>}
        </>
      )}
      <Wrong className="mt-4">{problem}</Wrong>
      <p className="tnum mt-6 border-t border-white/10 pt-4 text-[13px] text-calm">
        {a.today} of {a.perDay} interviews done today{a.limit !== null && `, ${a.total} of ${a.limit} in the course`}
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

const Go = ({ to, title, detail }: { to: string; title: string; detail: string }) => (
  <li>
    <Link to={to} className="flex items-center justify-between gap-4 py-3.5 hover:bg-white/[0.03]">
      <span className="min-w-0">
        <span className="block text-[15px] font-medium">{title}</span>
        <span className="block text-[13px] text-calm">{detail}</span>
      </span>
      <ArrowRight size={16} className="shrink-0 text-calm" aria-hidden />
    </Link>
  </li>
);
