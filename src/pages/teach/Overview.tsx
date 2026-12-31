/** The institute at a glance: KPIs, who needs attention, readiness, rounds, delivery, recent interviews, and batches. */
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, ShieldAlert } from 'lucide-react';
import type { AttentionReason, TeachOverview } from '../../../shared/views';
import { api, words } from '../../api/client';
import { useApi } from '../../api/useApi';
import { BarChart } from '../../components/charts';
import { Shell } from '../../components/Shell';
import { LinkButton, PageTitle, Quiet, READY, ROUND, Section, Stage, Stale, ago, day, due, kindOf, missingWords, pending, plural, sentence, textLink } from '../../components/parts';
import { ArtIcon, KpiCard, Pill, ROUND_META, SafetyPill, SegmentedBar, TONE, type Tone } from '../../components/visual';
import { Button, useToast } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useInstitute } from '../../lib/institute';
import { ATTENTION_META, BatchSelect, DeliveryBreakdown, attention, useBatches } from './shared';

const FIRST = 8;

const READY_TONE: Record<'ready' | 'on_the_way' | 'stuck' | 'early', Tone> = {
  ready: 'emerald',
  on_the_way: 'blue',
  stuck: 'amber',
  early: 'slate',
};

export default function Overview() {
  const { on } = useInstitute();
  const [batch, setBatch] = useState('');
  const batches = useBatches();
  const answer = useApi<TeachOverview>(on(`/teach/overview${batch ? `?batch=${batch}` : ''}`));
  const d = answer.data;
  return (
    <Shell width="wide" title="Overview">
      <PageTitle
        note={d && !d.seesAll ? 'You see the batches you teach.' : d ? `${d.seats.used} of ${d.seats.limit} student places taken.` : undefined}
        actions={(batches.data?.batches.length ?? 0) > 1 && <BatchSelect aria-label="Which batch" none="All batches" batches={batches.data?.batches} value={batch} onChange={(e) => setBatch(e.target.value)} />}
      >
        {d?.institute.name ?? 'Overview'}
      </PageTitle>
      {pending(answer) ?? <Content d={d!} batch={batch} reload={answer.reload} />}
      <Stale problem={d ? answer.problem : null} />
    </Shell>
  );
}

function Content({ d, batch, reload }: { d: TeachOverview; batch: string; reload: () => Promise<void> }) {
  const { on } = useInstitute();
  const toast = useToast();
  const [all, setAll] = useState(false);
  const [reasonFilter, setReasonFilter] = useState<AttentionReason | ''>('');
  const [busy, setBusy] = useState<string | null>(null);
  const nameOf = (id: string | null) => d.batches.find((b) => b.id === id)?.name;

  const weak = useMemo(
    () =>
      [...d.topics]
        .filter((t) => t.weak > 0)
        .sort((a, b) => Number(b.safety && b.weak > 0) - Number(a.safety && a.weak > 0) || b.weak / b.students - a.weak / a.students || a.percent - b.percent)
        .slice(0, 6),
    [d.topics],
  );

  const attentionReasons = useMemo(() => {
    const counts = new Map<AttentionReason, number>();
    for (const a of d.attention) counts.set(a.reason, (counts.get(a.reason) ?? 0) + 1);
    return [...counts.entries()];
  }, [d.attention]);

  const shownAttention = reasonFilter ? d.attention.filter((a) => a.reason === reasonFilter) : d.attention;
  const readyCount = d.readiness.filter((r) => r.ready.state === 'ready').length;
  const activePct = d.totals.students ? Math.round((d.totals.activeThisWeek / d.totals.students) * 100) : 0;
  const readyPct = d.totals.students ? Math.round((readyCount / d.totals.students) * 100) : 0;
  const dailyStudents = d.activity.map((a) => a.students);

  const approve = async (id: string, name: string) => {
    setBusy(id);
    try {
      await api.post(on(`/teach/students/${id}/approve`));
      toast.success(`${name} can start.`);
      await reload();
    } catch (e) {
      toast.error(words(e));
    } finally {
      setBusy(null);
    }
  };

  if (!d.batches.length && !d.totals.students && !d.totals.invited) {
    return (
      <Stage className="mt-6 flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-montserrat text-[23px] font-bold tracking-[-0.02em]">Set up your first class</h2>
          <ol className="mt-4 max-w-[58ch] list-decimal space-y-2.5 pl-5 text-[15px] leading-[1.55] text-calm marker:text-white">
            <li>Make a batch with its start date and course.</li>
            <li>Add your students by typing them, or bring in the list you already have in Excel.</li>
            <li>Send each one their link, or show the class link in the room.</li>
          </ol>
          <LinkButton to={on('/teach/batches')} size="lg" className="mt-6">Make a batch</LinkButton>
        </div>
        <ArtIcon kind="panel" size="hero" className="hidden sm:block" />
      </Stage>
    );
  }

  return (
    <>
      {/* Top KPI Strip */}
      <div className="settle settle-1 mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          label="Active this week"
          value={
            <span>
              {d.totals.activeThisWeek}
              <span className="ml-1 text-[16px] font-semibold text-calm-faint">/ {d.totals.students}</span>
            </span>
          }
          badge={d.totals.invited ? `${d.totals.invited} invited` : `${activePct}% active`}
          tone="blue"
          note={`${d.totals.interviewsThisWeek} interviews, ${d.totals.practiceThisWeek} practice answers`}
          spark={{ kind: 'bars', values: dailyStudents }}
          progress={{ value: d.totals.activeThisWeek, max: Math.max(1, d.totals.students), caption: `${activePct}% active in last 7 days` }}
        />

        <KpiCard
          label="Interview average"
          value={d.totals.average === null ? '—' : `${d.totals.average}%`}
          badge={d.totals.averageDelta !== null ? `${d.totals.averageDelta > 0 ? '+' : ''}${d.totals.averageDelta} pts` : `${d.totals.interviews.toLocaleString('en-IN')} total`}
          tone={d.totals.average !== null && d.totals.average >= 65 ? 'emerald' : 'violet'}
          note={
            d.totals.averageDelta !== null ? (
              <span className={cn('inline-flex items-center gap-1', d.totals.averageDelta > 0 ? 'text-success' : d.totals.averageDelta < 0 ? 'text-warning' : 'text-calm')}>
                {d.totals.averageDelta > 0 ? <ArrowUpRight size={13} aria-hidden /> : d.totals.averageDelta < 0 ? <ArrowDownRight size={13} aria-hidden /> : null}
                {d.totals.averageDelta === 0 ? 'Steady vs prior 2 weeks' : `${Math.abs(d.totals.averageDelta)} pts ${d.totals.averageDelta > 0 ? 'up' : 'down'} vs prior 2 weeks`}
              </span>
            ) : (
              'Last five interviews each'
            )
          }
          progress={d.totals.average !== null ? { value: d.totals.average, max: 100, caption: '65% benchmark for ready' } : undefined}
        />

        <KpiCard
          label="Written test avg"
          value={d.written.average === null ? '—' : `${d.written.average}%`}
          badge="IMU-CET"
          tone="cyan"
          note={
            d.written.weakestSubject
              ? `Weakest: ${d.written.weakestSubject.name} (${d.written.weakestSubject.percent}%)`
              : d.written.students > 0
                ? `${plural(d.written.students, 'student')} tested`
                : 'No full papers yet'
          }
          progress={d.written.average !== null ? { value: d.written.average, max: 100, caption: `${plural(d.written.students, 'student')} with papers` } : undefined}
        />

        <KpiCard
          label="Placement ready"
          value={
            <span>
              {readyCount}
              <span className="ml-1 text-[16px] font-semibold text-calm-faint">/ {d.totals.students}</span>
            </span>
          }
          badge={d.totals.unsafeOpen > 0 ? `${d.totals.unsafeOpen} unsafe` : d.totals.fairPlayOpen > 0 ? `${d.totals.fairPlayOpen} fair play` : `${readyPct}% ready`}
          tone={d.totals.unsafeOpen > 0 ? 'amber' : 'emerald'}
          note={
            d.totals.unsafeOpen > 0 ? (
              <span className="text-danger">{plural(d.totals.unsafeOpen, 'unsafe answer')} still open</span>
            ) : d.totals.fairPlayOpen > 0 ? (
              <span className="text-warning">{plural(d.totals.fairPlayOpen, 'student')} to review for fair play</span>
            ) : (
              'No open safety flags'
            )
          }
          progress={{ value: readyCount, max: Math.max(1, d.totals.students), caption: `${readyPct}% meeting all criteria` }}
        />
      </div>

      {/* Needs Attention */}
      <Section
        title={d.attention.length ? `Needs your attention (${d.attention.length})` : 'Needs your attention'}
        action={d.attention.length > 0 && <Link to={on('/teach/students?show=attention')} className={textLink}>Open in students</Link>}
      >
        <div className="rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
          {d.attention.length ? (
            <>
              {attentionReasons.length > 1 && (
                <div className="flex flex-wrap gap-1.5 border-b border-border px-4 py-3">
                  <button
                    type="button"
                    onClick={() => { setReasonFilter(''); setAll(false); }}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-[12.5px] font-medium transition-colors',
                      reasonFilter === '' ? 'border-accent bg-accent text-accent-on' : 'border-border bg-primary/50 text-calm hover:text-white',
                    )}
                  >
                    All ({d.attention.length})
                  </button>
                  {attentionReasons.map(([reason, count]) => (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => { setReasonFilter(reasonFilter === reason ? '' : reason); setAll(false); }}
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-[12.5px] font-medium transition-colors',
                        reasonFilter === reason ? 'border-accent bg-accent text-accent-on' : 'border-border bg-primary/50 text-calm hover:text-white',
                      )}
                    >
                      {ATTENTION_META[reason].short} ({count})
                    </button>
                  ))}
                </div>
              )}
              <ul className="divide-y divide-border">
                {(all ? shownAttention : shownAttention.slice(0, FIRST)).map((a) => {
                  const meta = ATTENTION_META[a.reason];
                  return (
                    <li key={`${a.id}-${a.reason}`} className="flex items-center justify-between gap-4 px-4 transition-colors hover:bg-primary/50">
                      <Link to={on(`/teach/students/${a.id}`)} className="flex min-w-0 flex-1 items-center gap-3 py-3">
                        <Pill tone={meta.tone} className="shrink-0">{meta.short}</Pill>
                        <span className="min-w-0">
                          <span className="block truncate text-[14.5px] font-medium text-white">{a.name}</span>
                          <span className="block truncate text-[13px] text-calm">
                            {attention(a.reason, a.days)}
                            {!batch && nameOf(a.batchId) && d.batches.length > 1 && ` · ${nameOf(a.batchId)}`}
                          </span>
                        </span>
                      </Link>
                      {a.reason === 'approve' ? (
                        <Button size="sm" loading={busy === a.id} disabled={busy !== null} onClick={() => void approve(a.id, a.name)}>Let them in</Button>
                      ) : (
                        <Link to={on(`/teach/students/${a.id}`)} aria-label={`Open ${a.name}`} className="text-calm hover:text-white">
                          <ArrowRight size={16} aria-hidden />
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
              {shownAttention.length > FIRST && (
                <div className="border-t border-border px-4 py-2.5">
                  <button type="button" className={textLink} onClick={() => setAll((v) => !v)}>
                    {all ? 'Show fewer' : `Show all ${shownAttention.length}`}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="p-5">
              <Quiet>Nobody needs action right now. Join requests, unsafe answers, fair-play flags, and students who go quiet appear here.</Quiet>
            </div>
          )}
        </div>
      </Section>

      {/* Readiness Pipeline */}
      {d.readiness.length > 0 && (
        <Section
          title="Readiness pipeline"
          note="Ready means 10+ interviews, 65%+ overall and in full mocks, with no unsafe answer or weak safety topic left."
          action={<Link to={on('/teach/students')} className={textLink}>All students</Link>}
        >
          <div className="rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)]">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]" role="img" aria-label="Student readiness distribution">
              {(['ready', 'on_the_way', 'stuck', 'early'] as const).map((k) => {
                const count = d.readiness.filter((r) => r.ready.state === k).length;
                if (!count) return null;
                return (
                  <div
                    key={k}
                    className={cn('h-full transition-[width] duration-300', TONE[READY_TONE[k]].bar)}
                    style={{ width: `${(count / d.readiness.length) * 100}%` }}
                    title={`${READY[k].label}: ${count}`}
                  />
                );
              })}
            </div>
            <div className="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {(['ready', 'on_the_way', 'stuck', 'early'] as const).map((k) => {
                const own = d.readiness.filter((r) => r.ready.state === k);
                return (
                  <div key={k} className="flex flex-col">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <span className={cn('h-2 w-2 rounded-full', TONE[READY_TONE[k]].bar)} aria-hidden />
                        <h3 className="text-[14.5px] font-semibold text-white">{READY[k].label}</h3>
                      </span>
                      <span className="tnum text-[14px] font-semibold text-calm">{own.length}</span>
                    </div>
                    <p className="mt-1 text-[12.5px] leading-[1.45] text-calm-faint">{READY[k].note}</p>
                    <ul className="mt-3 space-y-1.5 text-[13.5px]">
                      {own.slice(0, 5).map((r) => (
                        <li key={r.id} className="flex items-baseline justify-between gap-3">
                          <Link
                            to={on(`/teach/students/${r.id}`)}
                            title={r.ready.missing.length ? `Still missing: ${missingWords(r.ready.missing)}` : undefined}
                            className="min-w-0 truncate text-white/90 underline-offset-4 hover:text-white hover:underline"
                          >
                            {r.name}
                          </Link>
                          <span className="tnum shrink-0 text-[13px] text-calm">{r.average === null ? '—' : `${r.average}%`}</span>
                        </li>
                      ))}
                      {own.length === 0 && <li className="text-[13px] text-calm-faint">None</li>}
                    </ul>
                    {own.length > 5 && (
                      <Link to={on(`/teach/students${k === 'ready' || k === 'stuck' ? `?show=${k}` : ''}`)} className={cn(textLink, 'mt-2.5 inline-block !text-[13px]')}>
                        and {own.length - 5} more
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </Section>
      )}

      {/* Activity Chart + Round Performance */}
      <div className="mt-10 grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-semibold text-white">Daily practice activity</h2>
          </div>
          <p className="mt-1 text-[14px] text-calm">Active students per day over the last two weeks.</p>
          <div className="mt-3 flex-1 rounded-[16px] border border-border bg-surface p-4 shadow-[var(--lift)] sm:p-5">
            <BarChart
              name="Students practising"
              height={185}
              points={d.activity.map((a) => ({
                key: a.day,
                label: day(a.day),
                value: a.students,
                note: `${plural(a.interviews, 'interview')}, ${plural(a.practice, 'practice answer')}`,
              }))}
            />
          </div>
        </div>

        <div className="flex flex-col lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-semibold text-white">Performance by round</h2>
          </div>
          <p className="mt-1 text-[14px] text-calm">Class mastery across interview rounds.</p>
          <div className="mt-3 flex flex-1 flex-col justify-between gap-4 rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)]">
            <div className="space-y-4">
              {d.rounds.map((r) => {
                const meta = ROUND_META[r.round];
                return (
                  <div key={r.round} className="space-y-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <div>
                        <span className="text-[14.5px] font-semibold text-white">{ROUND[r.round]}</span>
                        <span className="ml-2 text-[12.5px] text-calm">
                          {r.students > 0 ? `${plural(r.students, 'student')}${r.weak > 0 ? ` · ${r.weak} weak topic${r.weak === 1 ? '' : 's'}` : ''}` : 'Not assessed yet'}
                        </span>
                      </div>
                      <span className="tnum text-[16px] font-bold text-white">{r.percent === null ? '—' : `${r.percent}%`}</span>
                    </div>
                    <SegmentedBar value={r.percent ?? 0} max={100} segments={10} tone={r.percent !== null && r.percent < 50 ? 'amber' : meta.tone} label={ROUND[r.round]} />
                  </div>
                );
              })}
            </div>
            <div className="border-t border-border pt-3 text-[13px] text-calm">
              <Link to={on('/teach/batches')} className={textLink}>Open topic heatmaps by batch</Link>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Interviews + Class Composure / Delivery */}
      <div className="mt-10 grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col lg:col-span-7">
          <h2 className="text-[17px] font-semibold text-white">Recent interviews</h2>
          <p className="mt-1 text-[14px] text-calm">Latest completed interviews across your batches.</p>
          <div className="mt-3 flex-1 rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
            {d.recentInterviews.length ? (
              <ul className="divide-y divide-border">
                {d.recentInterviews.slice(0, 6).map((r) => {
                  const scoreTone: Tone = r.percent === null ? 'slate' : r.percent >= 70 ? 'emerald' : r.percent >= 50 ? 'blue' : 'amber';
                  return (
                    <li key={r.id}>
                      <Link to={on(`/teach/reports/${r.id}`)} className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-primary/50">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-[14.5px] font-medium text-white">{r.studentName}</span>
                            {r.unsafe > 0 && <Pill tone="rose" icon={ShieldAlert}>{r.unsafe} unsafe</Pill>}
                            {r.fairPlay === 'look' && <Pill tone="amber" icon={AlertTriangle}>Fair play</Pill>}
                            {r.benchmark && <Pill tone="violet">Progress test</Pill>}
                          </div>
                          <p className="mt-0.5 truncate text-[12.5px] text-calm">
                            {kindOf(r.kind, r.company)}
                            {!batch && r.batchName && d.batches.length > 1 && ` · ${r.batchName}`}
                            {' · '}
                            {ago(r.date).toLowerCase()}
                          </p>
                        </div>
                        <Pill tone={scoreTone} className="tnum shrink-0 font-semibold">
                          {r.percent === null ? 'Pending' : `${r.percent}%`}
                        </Pill>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="p-5"><Quiet>Completed student interviews will appear here with quick links to their reports.</Quiet></div>
            )}
          </div>
        </div>

        <div className="flex flex-col lg:col-span-5">
          <h2 className="text-[17px] font-semibold text-white">How the class comes across</h2>
          <p className="mt-1 text-[14px] text-calm">
            {d.delivery ? `From ${plural(d.delivery.total, 'spoken answer')} in the last 30 days. Never changes marks.` : 'Voice, pace, and wording signals across recent interviews.'}
          </p>
          <div className="mt-3 flex-1 rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)]">
            {d.delivery ? (
              <DeliveryBreakdown delivery={d.delivery} />
            ) : (
              <Quiet>
                {d.institute.moods
                  ? 'Not enough spoken interview readings in the last 30 days yet.'
                  : 'Delivery reading is currently turned off in Institute settings.'}
              </Quiet>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Operational Row: Weak Topics, Batches, Open Work */}
      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        <Section
          className="mt-0"
          title="What the whole class misses"
          action={<Link to={on('/teach/tests?tab=cet')} className={textLink}>Written tests</Link>}
          note="Share of assessed students who need work on each topic. Safety topics come first."
        >
          <div className="rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)]">
            {weak.length ? (
              <ul className="divide-y divide-border">
                {weak.map((t) => {
                  const share = Math.round((t.weak / t.students) * 100);
                  return (
                    <li key={t.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-[14.5px] font-medium text-white">{sentence(t.name)}</span>
                          {t.safety && <SafetyPill />}
                        </div>
                        <span className="tnum shrink-0 text-[13px] text-calm">{t.weak} of {t.students}</span>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <SegmentedBar value={share} max={100} segments={10} tone={t.safety ? 'rose' : 'amber'} label={`Need work on ${t.name}`} className="flex-1" />
                        <span className="tnum w-11 shrink-0 text-right text-[13px] font-semibold text-white">{share}%</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Quiet>Nothing stands out yet. A topic is judged after a few answers.</Quiet>
            )}
          </div>
        </Section>

        <div className="space-y-6">
          <Section className="mt-0" title="Batches" action={<Link to={on('/teach/batches')} className={textLink}>All batches</Link>}>
            <div className="rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
              {d.batches.length ? (
                <ul className="divide-y divide-border">
                  {d.batches.map((b) => (
                    <li key={b.id}>
                      <Link to={on(`/teach/batches/${b.id}`)} className="block px-4 py-3.5 transition-colors hover:bg-primary/50">
                        <div className="flex items-baseline justify-between gap-3">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span className="truncate text-[15px] font-semibold text-white">{b.name}</span>
                            {b.waiting > 0 && <Pill tone="blue">{b.waiting} waiting</Pill>}
                            {b.unsafe > 0 && <Pill tone="rose">{b.unsafe} unsafe</Pill>}
                          </div>
                          <span className="tnum shrink-0 text-[15px] font-bold text-white">{b.average === null ? '—' : `${b.average}%`}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-calm">
                          <span>{b.week ? `Week ${b.week} of 13` : `Starts ${day(b.startsOn)}`} · {b.activeThisWeek} of {b.students} active</span>
                          <span>{b.ready} ready</span>
                        </div>
                        {b.week && (
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, Math.round((b.week / 13) * 100))}%` }} />
                          </div>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="p-5"><Quiet>No batches yet.</Quiet></div>
              )}
            </div>
          </Section>

          <Section
            className="mt-0"
            title={d.assignments.open ? `Open work (${d.assignments.open})` : 'Open work'}
            action={<Link to={on('/teach/work')} className={textLink}>Manage work</Link>}
          >
            <div className="rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
              {d.assignments.items.length ? (
                <ul className="divide-y divide-border">
                  {d.assignments.items.slice(0, 4).map((a) => {
                    const pct = a.people > 0 ? Math.round((a.done / a.people) * 100) : 0;
                    const w = due(a.dueOn);
                    return (
                      <li key={a.id} className="px-4 py-3">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 truncate text-[14px] font-medium text-white">{sentence(a.title)}</span>
                          <span className="tnum shrink-0 text-[13px] font-semibold text-white">{a.done}/{a.people}</span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2 text-[12.5px] text-calm">
                          <span>{a.batchName ?? plural(a.people, 'student')}</span>
                          <span className={cn(w.late && 'text-warning')}>{w.text}</span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                          <div className={cn('h-full rounded-full', pct === 100 ? TONE.emerald.bar : w.late ? TONE.amber.bar : TONE.blue.bar)} style={{ width: `${pct}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="p-5"><Quiet>No open assignments. Assign a drill, lesson, or written test from Work.</Quiet></div>
              )}
            </div>
          </Section>
        </div>
      </div>
    </>
  );
}
