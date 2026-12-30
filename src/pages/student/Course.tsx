/** The thirteen weeks: visual hero card for this week, written-test banner, and expandable week cards. */
import { Link } from 'react-router';
import { ArrowRight, BookOpen, Check, ChevronDown, FilePenLine, ShieldAlert, Sparkles } from 'lucide-react';
import type { CourseView } from '../../../shared/views';
import { useApi } from '../../api/useApi';
import { PageTitle, Section, day, pending, sentence } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { BannerArt, IconTile, Pill, ROUND_META, SafetyPill, SegmentedBar, StandingPill } from '../../components/visual';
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
            <div className="settle settle-1 mt-6 overflow-hidden rounded-[18px] border border-border bg-surface shadow-[var(--lift)]">
              {/* Pastel header band (Ref 1 style) */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[rgb(var(--edge-blue))] bg-[rgb(var(--tint-blue))]/55 px-5 py-5 sm:px-7">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-0.5 text-[12px] font-semibold text-white shadow-sm">
                      <Sparkles size={12} className="text-[rgb(var(--hue-blue))]" aria-hidden />
                      Week {now.week} of {d!.weeks.length}
                    </span>
                    {now.benchmark && <Pill tone="violet">Progress test</Pill>}
                  </div>
                  <h2 className="mt-2.5 font-montserrat text-[22px] font-bold leading-[1.2] tracking-[-0.02em] text-white sm:text-[25px]">{now.title}</h2>
                  {now.benchmark && <p className="mt-1.5 text-[13.5px] text-calm">There is a progress test this week: do the full mock first.</p>}
                  {now.topics.length > 0 && (
                    <div className="mt-3.5 max-w-[260px]">
                      <div className="tnum mb-1 text-[12px] font-medium text-calm">
                        {now.topics.filter((t) => t.standing === 'strong').length} of {now.topics.length} topics strong
                      </div>
                      <SegmentedBar
                        value={now.topics.filter((t) => t.standing === 'strong').length}
                        max={now.topics.length}
                        segments={Math.min(10, Math.max(2, now.topics.length))}
                        tone="blue"
                        label="This week's progress"
                      />
                    </div>
                  )}
                </div>
                <BannerArt kind="course" className="hidden h-[68px] w-[96px] shrink-0 sm:block" />
              </div>

              <div className="p-4 sm:p-6">
                {now.topics.length ? (
                  <Topics topics={now.topics} />
                ) : (
                  <p className="max-w-[60ch] text-[14px] leading-[1.55] text-calm">{now.week === 12 ? 'No new topics. Interviews this week go back to what you find hardest.' : 'No new topics. Full mocks, as close to the day as we can make them.'}</p>
                )}
              </div>
            </div>
          )}

          {/* Written test banner card */}
          <Link to="/test" className="group mt-5 flex items-center gap-4 rounded-[16px] border border-[rgb(var(--edge-cyan))] bg-[rgb(var(--tint-cyan))]/45 p-4 shadow-[var(--lift)] transition-all hover:border-[rgb(var(--hue-cyan))] sm:p-5">
            <IconTile icon={FilePenLine} tone="cyan" size="lg" className="!bg-surface" />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold text-white">The written test has a plan of its own</span>
              <span className="mt-0.5 block text-[13.5px] text-calm">Thirteen weeks of physics, maths, chemistry, English, general knowledge and aptitude.</span>
            </span>
            <ArrowRight size={18} className="shrink-0 text-[rgb(var(--hue-cyan))] transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>

          <Section title={now ? 'All weeks' : 'The weeks'}>
            <div className="space-y-2.5">
              {d!.weeks.map((w) => <WeekRow key={w.week} week={w} state={!d!.week ? 'ahead' : w.week < d!.week ? 'past' : w.week === d!.week ? 'now' : 'ahead'} />)}
              {d!.extra.length > 0 && <WeekRow week={{ week: 0, title: 'More topics for your course', benchmark: false, topics: d!.extra }} state="ahead" />}
            </div>
          </Section>
        </>
      )}
    </Shell>
  );
}

function WeekRow({ week: w, state }: { week: Week; state: 'past' | 'now' | 'ahead' }) {
  const strong = w.topics.filter((t) => t.standing === 'strong').length;
  return (
    <details className={cn('group overflow-hidden rounded-[14px] border bg-surface shadow-[var(--lift)]', state === 'now' ? 'border-[rgb(var(--edge-blue))]' : 'border-border')}>
      <summary className="flex cursor-pointer list-none items-center gap-3.5 px-4 py-3.5 hover:bg-primary/40 sm:gap-4">
        <span
          className={cn(
            'tnum flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border text-[14px] font-bold',
            state === 'now'
              ? 'border-transparent bg-accent text-accent-on'
              : state === 'past' && w.topics.length > 0 && strong === w.topics.length
                ? 'border-[rgb(var(--edge-emerald))] bg-[rgb(var(--tint-emerald))] text-[rgb(var(--hue-emerald))]'
                : 'border-border bg-primary text-calm',
          )}
        >
          {w.week || '+'}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className={cn('text-[15px] font-semibold', state === 'ahead' ? 'text-white/85' : 'text-white')}>{w.title}</span>
            {state === 'now' && <Pill tone="blue">This week</Pill>}
            {w.benchmark && <Pill tone="violet">Progress test</Pill>}
          </span>
          <span className="tnum mt-0.5 block text-[12.5px] text-calm">
            {w.topics.length > 0 ? `${strong} of ${w.topics.length} topics strong` : 'No new topics'}
          </span>
        </span>
        {w.topics.length > 0 && (
          <div className="hidden w-24 sm:block">
            <SegmentedBar value={strong} max={w.topics.length} segments={Math.min(8, Math.max(2, w.topics.length))} tone={strong === w.topics.length ? 'emerald' : state === 'now' ? 'blue' : 'slate'} label={`Week ${w.week}`} />
          </div>
        )}
        <ChevronDown size={16} className="shrink-0 text-calm transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-border bg-primary/30 p-3.5 sm:p-4">
        {w.topics.length ? <Topics topics={w.topics} /> : <p className="text-[13.5px] text-calm">Interviews go back to the topics you find hardest.</p>}
      </div>
    </details>
  );
}

const Topics = ({ topics, className }: { topics: Topic[]; className?: string }) => {
  const focus = topics.findIndex((t) => t.standing === 'weak');
  return (
    <ul className={cn('grid gap-2.5 sm:grid-cols-2', className)}>
      {topics.map((t, idx) => {
        const meta = ROUND_META[t.round];
        const primary = idx === focus;
        return (
          <li key={t.id} className="flex flex-col rounded-[12px] border border-border bg-surface p-3.5 transition-colors hover:border-border-strong">
            <div className="flex items-start gap-3">
              <IconTile icon={t.safety ? ShieldAlert : meta.icon} tone={t.safety ? 'rose' : meta.tone} size="sm" />
              <div className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-semibold leading-snug text-white">{sentence(t.name)}</span>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <StandingPill standing={t.standing} short />
                  {t.safety && <SafetyPill />}
                  {t.read && <Pill tone="emerald" icon={Check}>Read</Pill>}
                </div>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2 border-t border-border pt-2.5">
              <Link
                to={`/lessons/${encodeURIComponent(t.id)}`}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-primary/60 px-2.5 py-1.5 text-[13px] font-medium text-white transition-colors hover:border-border-strong hover:bg-primary"
              >
                <BookOpen size={13} className="text-calm" aria-hidden />
                Lesson
              </Link>
              <Link
                to={`/practice?topic=${encodeURIComponent(t.id)}`}
                className={cn(
                  'inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors',
                  primary
                    ? 'bg-accent text-accent-on hover:bg-accent-hover'
                    : 'border border-border-strong bg-surface text-white hover:bg-primary',
                )}
              >
                Practise
              </Link>
            </div>
          </li>
        );
      })}
    </ul>
  );
};
