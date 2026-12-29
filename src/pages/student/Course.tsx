/** The thirteen weeks, with this week open. */
import { Link } from 'react-router';
import { ArrowRight, Check, ChevronDown } from 'lucide-react';
import type { CourseView } from '../../../shared/views';
import { useApi } from '../../api/useApi';
import { PageTitle, STANDING, Section, Stage, day, pending, sentence } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { cn } from '../../lib/cn';

type Week = CourseView['weeks'][number];
type Topic = Week['topics'][number];

export default function Course() {
  const course = useApi<CourseView>('/learn/course');
  const d = course.data;
  const now = d?.weeks.find((w) => w.week === d.week) ?? null;
  return (
    <Shell title="Course">
      <PageTitle note={d && `${d.course ? `${d.course}. ` : ''}Thirteen weeks, each with its own topics. Read a lesson, practise it, then meet it in an interview.${d.startsOn && !d.week ? ` It starts on ${day(d.startsOn)}.` : ''}`}>Your course</PageTitle>
      {pending(course) ?? (
        <>
          {now && (
            <Stage className="mt-6">
              <p className="text-[14px] text-calm">This week, week {now.week} of {d!.weeks.length}</p>
              <h2 className="mt-1.5 font-montserrat text-[23px] font-bold leading-[1.2] tracking-[-0.02em]">{now.title}</h2>
              {now.benchmark && <p className="mt-2 text-[14px] text-calm">There is a progress test this week: do the full mock first.</p>}
              {now.topics.length ? <Topics topics={now.topics} className="mt-4" /> : <p className="mt-3 max-w-[60ch] text-[15px] leading-[1.55] text-calm">{now.week === 12 ? 'No new topics. Interviews this week go back to what you find hardest.' : 'No new topics. Full mocks, as close to the day as we can make them.'}</p>}
            </Stage>
          )}
          <Link to="/test" className="mt-6 flex items-center justify-between gap-4 border-y border-white/10 py-4 hover:bg-white/[0.03]">
            <span>
              <span className="block text-[15px] font-medium">The written test has a plan of its own</span>
              <span className="mt-0.5 block text-[14px] text-calm">Thirteen weeks of physics, maths, chemistry, English, general knowledge and aptitude.</span>
            </span>
            <ArrowRight size={16} className="shrink-0 text-calm" aria-hidden />
          </Link>
          <Section title={now ? 'All weeks' : 'The weeks'}>
            {d!.weeks.map((w) => <WeekRow key={w.week} week={w} state={!d!.week ? 'ahead' : w.week < d!.week ? 'past' : w.week === d!.week ? 'now' : 'ahead'} />)}
            {d!.extra.length > 0 && <WeekRow week={{ week: 0, title: 'More topics for your course', benchmark: false, topics: d!.extra }} state="ahead" />}
          </Section>
        </>
      )}
    </Shell>
  );
}

function WeekRow({ week: w, state }: { week: Week; state: 'past' | 'now' | 'ahead' }) {
  const strong = w.topics.filter((t) => t.standing === 'strong').length;
  return (
    <details className="group border-t border-white/10 last:border-b">
      <summary className="flex cursor-pointer list-none items-center gap-4 py-3.5">
        <span className={cn('tnum w-7 shrink-0 text-[15px] font-semibold', state === 'now' ? 'text-white' : 'text-calm-faint')}>{w.week || ''}</span>
        <span className="min-w-0 flex-1">
          <span className={cn('block text-[15px] font-medium', state === 'ahead' ? 'text-white/80' : 'text-white')}>{w.title}</span>
          <span className="block text-[13px] text-calm">
            {[w.benchmark && 'Progress test', state === 'now' && 'This week', w.topics.length > 0 && `${strong} of ${w.topics.length} topics strong`].filter(Boolean).join(', ') || (w.topics.length ? '' : 'No new topics')}
          </span>
        </span>
        <ChevronDown size={16} className="shrink-0 text-calm transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      {w.topics.length ? <Topics topics={w.topics} className="pb-4 pl-11" /> : <p className="pb-4 pl-11 text-[14px] text-calm">Interviews go back to the topics you find hardest.</p>}
    </details>
  );
}

const Topics = ({ topics, className }: { topics: Topic[]; className?: string }) => (
  <ul className={cn('divide-y divide-white/[0.07]', className)}>
    {topics.map((t) => (
      <li key={t.id} className="flex flex-col gap-x-5 gap-y-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <span className="min-w-0">
          <span className="block text-[15px]">{sentence(t.name)}{t.safety && <span className="text-[13px] text-calm"> (safety)</span>}</span>
          <span className={cn('block text-[13px]', STANDING[t.standing].className)}>{STANDING[t.standing].label}</span>
        </span>
        <span className="-ml-2.5 flex shrink-0 items-center gap-1 text-[14px] font-medium sm:ml-0">
          <Link to={`/lessons/${encodeURIComponent(t.id)}`} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-white hover:bg-white/[0.07]">{t.read && <Check size={14} className="text-success" aria-label="Read" />}Lesson</Link>
          <Link to={`/practice?topic=${encodeURIComponent(t.id)}`} className="rounded-lg px-2.5 py-1.5 text-white hover:bg-white/[0.07]">Practise</Link>
        </span>
      </li>
    ))}
  </ul>
);
