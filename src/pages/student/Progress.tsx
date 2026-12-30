/** How it is going: scores over time, the progress tests, each round, each topic. */
import { Link } from 'react-router';
import type { ProgressView } from '../../../shared/views';
import { useApi } from '../../api/useApi';
import { LineChart } from '../../components/charts';
import { Shell } from '../../components/Shell';
import { Figures, Meter, PageTitle, Quiet, ROUND, Rows, STANDING, STANDING_ORDER, Section, ago, day, pending, plural, sentence, today } from '../../components/parts';
import { cn } from '../../lib/cn';

export default function Progress() {
  const answer = useApi<ProgressView>('/learn/progress');
  const d = answer.data;
  const scored = d?.interviews.filter((i) => i.percent !== null) ?? [];
  return (
    <Shell title="Progress">
      <PageTitle note="Scores are from your interviews. Practice moves your topics, not your score.">Your progress</PageTitle>
      {pending(answer) ?? (
        <>
          <Figures className="settle settle-1 mt-6" items={[
            { label: 'Last five interviews', value: d!.average === null ? 'None yet' : `${d!.average}%`, note: d!.band },
            { label: 'Interviews', value: d!.interviews.length },
            { label: 'Answers marked', value: d!.answered.toLocaleString('en-IN') },
            { label: 'Days in a row', value: d!.streak },
          ]} />

          <Section title="Interview scores" note={scored.some((i) => i.benchmark) ? 'The open circles are progress tests. They repeat the same topics, so they are the fairest comparison.' : undefined}>
            {scored.length > 1
              ? <LineChart name="Interview score" max={100} format={(v) => `${Math.round(v)}%`} points={scored.map((i) => ({ key: i.id, label: day(i.date), value: i.percent!, marked: i.benchmark, note: i.benchmark ? 'progress test' : undefined }))} />
              : <Quiet>{scored.length === 1 ? `Your first interview scored ${scored[0]!.percent}%. A line appears here after the second.` : 'Your scores appear here once you have done two interviews.'}</Quiet>}
          </Section>

          {d!.benchmarks.length > 0 && (
            <Section title="Progress tests" note="In week 1, week 7 and week 13.">
              <Rows>
                {d!.benchmarks.map((b, i) => {
                  const from = d!.benchmarks[0]!;
                  const up = b.percent! - from.percent!;
                  return (
                    <li key={b.id}>
                      <Link to={`/reports/${b.id}`} className="grid grid-cols-[1fr_1fr] items-center gap-4 py-3.5 hover:bg-white/[0.03]">
                        <span className="text-[15px]">{day(b.date)}<span className="block text-[13px] text-calm">{i === 0 ? 'Where you began' : up === 0 ? 'The same as the first' : `${Math.abs(up)} points ${up > 0 ? 'above' : 'below'} the first`}</span></span>
                        <Meter percent={b.percent} label={`Progress test on ${day(b.date)}`} />
                      </Link>
                    </li>
                  );
                })}
              </Rows>
            </Section>
          )}

          <Section title="By round, last four weeks">
            <Rows>
              {d!.rounds.map((r) => (
                <li key={r.round} className="grid gap-2 py-3.5 sm:grid-cols-2 sm:items-center">
                  <span className="text-[15px]">{ROUND[r.round]}<span className="block text-[13px] text-calm">{plural(r.marked, 'answer')}</span></span>
                  {r.marked ? <Meter percent={r.percent} label={ROUND[r.round]} /> : <span className="text-[14px] text-calm sm:text-right">Nothing yet</span>}
                </li>
              ))}
            </Rows>
          </Section>

          <Section title="Days you practised"><Days active={d!.activeDays} /></Section>

          <Section title="Topics" note="A topic needs three answers before it is judged.">
            {STANDING_ORDER.map((s) => {
              const topics = d!.topics.filter((t) => t.standing === s);
              if (!topics.length) return null;
              return (
                <details key={s} open={s === 'weak'} className="group border-t border-white/10 last:border-b">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3.5 text-[15px] font-medium"><span className={STANDING[s].className}>{STANDING[s].label}</span><span className="tnum text-[14px] font-normal text-calm">{topics.length}</span></summary>
                  <ul className="pb-3">
                    {topics.map((t) => (
                      <li key={t.id}>
                        <Link to={`/practice?topic=${encodeURIComponent(t.id)}`} className="-mx-2 flex items-center justify-between gap-4 rounded-lg px-2 py-2 text-[14px] hover:bg-white/5">
                          <span>{sentence(t.name)}{t.safety && <span className="text-calm"> (safety)</span>}</span>
                          <span className="tnum shrink-0 text-calm">{t.lastMark === null ? '' : `Last mark ${t.lastMark} of 4, ${ago(t.lastAt).toLowerCase()}`}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </details>
              );
            })}
          </Section>
        </>
      )}
    </Shell>
  );
}

/** Four weeks as a calendar strip, Monday first. */
function Days({ active }: { active: string[] }) {
  const on = new Set(active);
  const toMonday = (new Date().getDay() + 6) % 7;
  const days = Array.from({ length: 28 }, (_, i) => today(i - 21 - toMonday));
  const now = today();
  const done = days.filter((d) => on.has(d)).length;
  return (
    <div>
      <div className="grid w-fit grid-cols-7 gap-1.5" role="img" aria-label={`Practised on ${done} of the last 28 days`}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="pb-0.5 text-center text-[12px] text-calm-faint">{d}</span>)}
        {days.map((d) => <span key={d} title={day(d)} className={cn('flex h-8 w-8 items-center justify-center rounded-md text-[12px]', on.has(d) ? 'bg-accent font-semibold text-accent-on' : d > now ? 'text-calm-faint' : 'bg-white/[0.06] text-calm-faint', d === now && 'ring-1 ring-white/60 ring-offset-2 ring-offset-primary')}>{Number(d.slice(8))}</span>)}
      </div>
      <p className="mt-3 text-[14px] text-calm">{done === 0 ? 'None in the last four weeks.' : `${plural(done, 'day')} in the last four weeks.`}</p>
    </div>
  );
}
