/** How it is going: Ref 3/4 KPI cards with sparklines & segmented bars, score chart, round cards, streak grid, and topic cards. */
import { Link } from 'react-router';
import { ChevronDown, ShieldAlert, TrendingUp } from 'lucide-react';
import type { ProgressView } from '../../../shared/views';
import { useApi } from '../../api/useApi';
import { LineChart } from '../../components/charts';
import { Shell } from '../../components/Shell';
import { PageTitle, Quiet, ROUND, STANDING, STANDING_ORDER, Section, ago, day, pending, plural, sentence, today } from '../../components/parts';
import { IconTile, KpiCard, Pill, ROUND_META, STANDING_META, SegmentedBar, TONE } from '../../components/visual';
import { cn } from '../../lib/cn';

export default function Progress() {
  const answer = useApi<ProgressView>('/learn/progress');
  const d = answer.data;
  const scored = d?.interviews.filter((i) => i.percent !== null) ?? [];
  const scoreValues = scored.slice(-12).map((i) => i.percent!);
  const strongTopics = d ? d.topics.filter((t) => t.standing === 'strong').length : 0;

  return (
    <Shell title="Progress">
      <PageTitle note="Scores are from your interviews. Practice moves your topics, not your score.">Your progress</PageTitle>
      {pending(answer) ?? (
        <>
          <div className="settle settle-1 mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <KpiCard
              label="Last 5 average"
              value={d!.average === null ? '—' : `${d!.average}%`}
              badge="Interviews"
              tone="blue"
              note={d!.band ?? 'Take an interview to score'}
              spark={scoreValues.length > 0 ? { kind: 'line', values: scoreValues } : undefined}
              progress={d!.average !== null ? { value: d!.average, max: 100, caption: `${d!.average}% of target 100%` } : undefined}
            />
            <KpiCard
              label="Interviews"
              value={d!.interviews.length}
              badge="Total"
              tone="violet"
              note={`${d!.benchmarks.length} progress test${d!.benchmarks.length === 1 ? '' : 's'}`}
              spark={scoreValues.length > 0 ? { kind: 'bars', values: scoreValues } : undefined}
              progress={{ value: Math.min(20, d!.interviews.length), max: 20, caption: `${d!.interviews.length} completed` }}
            />
            <KpiCard
              label="Answers marked"
              value={d!.answered.toLocaleString('en-IN')}
              badge="Practice"
              tone="emerald"
              note={`${strongTopics} of ${d!.topics.length} topics strong`}
              progress={{ value: strongTopics, max: Math.max(1, d!.topics.length), caption: `${Math.round((strongTopics / Math.max(1, d!.topics.length)) * 100)}% topics strong` }}
            />
            <KpiCard
              label="Days in a row"
              value={`${d!.streak}d`}
              badge="Streak"
              tone="amber"
              note={`${d!.activeDays.length} active in last 28 days`}
              progress={{ value: Math.min(7, d!.streak), max: 7, caption: `${Math.min(7, d!.streak)} of 7 this week` }}
            />
          </div>

          <Section title="Interview scores" note={scored.some((i) => i.benchmark) ? 'The open circles are progress tests. They repeat the same topics, so they are the fairest comparison.' : undefined}>
            <div className="rounded-[16px] border border-border bg-surface p-4 shadow-[var(--lift)] sm:p-6">
              {scored.length > 1
                ? <LineChart name="Interview score" max={100} format={(v) => `${Math.round(v)}%`} points={scored.map((i) => ({ key: i.id, label: day(i.date), value: i.percent!, marked: i.benchmark, note: i.benchmark ? 'progress test' : undefined }))} />
                : <Quiet>{scored.length === 1 ? `Your first interview scored ${scored[0]!.percent}%. A line appears here after the second.` : 'Your scores appear here once you have done two interviews.'}</Quiet>}
            </div>
          </Section>

          {d!.benchmarks.length > 0 && (
            <Section title="Progress tests" note="In week 1, week 7 and week 13.">
              <ul className="space-y-2.5">
                {d!.benchmarks.map((b, i) => {
                  const from = d!.benchmarks[0]!;
                  const up = b.percent! - from.percent!;
                  return (
                    <li key={b.id}>
                      <Link to={`/reports/${b.id}`} className="flex flex-wrap items-center gap-4 rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)] transition-colors hover:border-border-strong">
                        <IconTile icon={TrendingUp} tone={up >= 0 ? 'emerald' : 'amber'} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-semibold text-white">{day(b.date)}</span>
                          <span className="block text-[13px] text-calm">{i === 0 ? 'Where you began' : up === 0 ? 'The same as the first' : `${Math.abs(up)} points ${up > 0 ? 'above' : 'below'} the first`}</span>
                        </span>
                        <div className="flex w-full items-center gap-3 sm:w-52">
                          <SegmentedBar value={b.percent ?? 0} max={100} segments={10} tone={up >= 0 ? 'emerald' : 'amber'} label={`Progress test on ${day(b.date)}`} className="flex-1" />
                          <span className="tnum w-11 text-right text-[15px] font-bold text-white">{b.percent}%</span>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Section>
          )}

          <Section title="By round, last four weeks">
            <div className="grid gap-3 sm:grid-cols-2">
              {d!.rounds.map((r) => {
                const meta = ROUND_META[r.round];
                return (
                  <div key={r.round} className="rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <IconTile icon={meta.icon} tone={meta.tone} size="sm" />
                        <div>
                          <span className="block text-[14.5px] font-semibold text-white">{ROUND[r.round]}</span>
                          <span className="block text-[12px] text-calm">{plural(r.marked, 'answer')}</span>
                        </div>
                      </div>
                      <span className="tnum text-[18px] font-bold text-white">{r.marked && r.percent !== null ? `${r.percent}%` : '—'}</span>
                    </div>
                    <div className="mt-3">
                      {r.marked
                        ? <SegmentedBar value={r.percent ?? 0} max={100} segments={10} tone={meta.tone} label={ROUND[r.round]} />
                        : <span className="text-[12.5px] text-calm-faint">Nothing marked yet</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </Section>

          <Section title="Days you practised">
            <div className="rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)]">
              <Days active={d!.activeDays} />
            </div>
          </Section>

          <Section title="Topics" note="A topic needs three answers before it is judged.">
            <div className="space-y-2.5">
              {STANDING_ORDER.map((s) => {
                const topics = d!.topics.filter((t) => t.standing === s);
                if (!topics.length) return null;
                const sm = STANDING_META[s];
                return (
                  <details key={s} open={s === 'weak'} className="group overflow-hidden rounded-[14px] border border-border bg-surface shadow-[var(--lift)]">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3.5 hover:bg-primary/40">
                      <span className="flex items-center gap-2.5">
                        <IconTile icon={sm.icon} tone={sm.tone} size="sm" />
                        <span className="text-[15px] font-semibold text-white">{STANDING[s].label}</span>
                      </span>
                      <span className="flex items-center gap-2.5">
                        <Pill tone={sm.tone}>{topics.length}</Pill>
                        <ChevronDown size={16} className="text-calm transition-transform group-open:rotate-180" aria-hidden />
                      </span>
                    </summary>
                    <ul className="divide-y divide-border border-t border-border bg-primary/30 px-2 py-1">
                      {topics.map((t) => (
                        <li key={t.id}>
                          <Link to={`/practice?topic=${encodeURIComponent(t.id)}`} className="flex items-center justify-between gap-4 rounded-lg px-2.5 py-2.5 text-[14px] hover:bg-surface">
                            <span className="flex items-center gap-2">
                              {t.safety && <ShieldAlert size={14} className={TONE.rose.text} aria-label="Safety" />}
                              <span className="font-medium text-white">{sentence(t.name)}</span>
                            </span>
                            <span className="tnum shrink-0 text-[12.5px] text-calm">{t.lastMark === null ? '' : `Last mark ${t.lastMark} of 4, ${ago(t.lastAt).toLowerCase()}`}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </details>
                );
              })}
            </div>
          </Section>
        </>
      )}
    </Shell>
  );
}

/** Four weeks as a crisp heatmap calendar strip, Monday first. */
function Days({ active }: { active: string[] }) {
  const on = new Set(active);
  const toMonday = (new Date().getDay() + 6) % 7;
  const days = Array.from({ length: 28 }, (_, i) => today(i - 21 - toMonday));
  const now = today();
  const done = days.filter((d) => on.has(d)).length;
  return (
    <div>
      <div className="grid w-fit grid-cols-7 gap-2" role="img" aria-label={`Practised on ${done} of the last 28 days`}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="pb-0.5 text-center text-[11px] font-semibold uppercase text-calm-faint">{d}</span>)}
        {days.map((d) => (
          <span
            key={d}
            title={day(d)}
            className={cn(
              'tnum flex h-9 w-9 items-center justify-center rounded-[9px] border text-[12px] font-medium transition-colors',
              on.has(d)
                ? 'border-[rgb(var(--edge-emerald))] bg-[#10B981] font-semibold text-[#fff]'
                : d > now
                  ? 'border-transparent text-calm-faint/60'
                  : 'border-border bg-primary text-calm-faint',
              d === now && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
            )}
          >
            {Number(d.slice(8))}
          </span>
        ))}
      </div>
      <p className="mt-3 text-[13.5px] text-calm">{done === 0 ? 'None in the last four weeks.' : `${plural(done, 'day')} in the last four weeks.`}</p>
    </div>
  );
}
