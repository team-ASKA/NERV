/** One class: KPIs, class link, this week's syllabus, benchmark progression, and readable topic heatmap. */
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import type { BatchDetail, BatchView } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi, type Answer } from '../../api/useApi';
import { Qr } from '../../components/Qr';
import { Shell } from '../../components/Shell';
import { CopyButton, LinkButton, PageTitle, Quiet, ROUND, Section, Stale, Wrong, day, pending, plural, sentence } from '../../components/parts';
import { KpiCard, Pill, SafetyPill, SegmentedBar, TONE } from '../../components/visual';
import { Button, Menu, Modal, Select, useConfirm } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useInstitute } from '../../lib/institute';
import { BatchForm } from './Batches';
import { useBatches } from './shared';

export default function Batch() {
  const { id = '' } = useParams();
  const { on } = useInstitute();
  const answer = useApi<BatchDetail>(on(`/teach/batches/${id}`));
  const list = useBatches();
  const [editing, setEditing] = useState(false);
  const navigate = useNavigate();
  const go = useAction();
  const ask = useConfirm();
  const b = answer.data?.batch;
  const patch = (archived: boolean) => void go.run(async () => {
    await api.patch(on(`/teach/batches/${id}`), { archived });
    await Promise.all([answer.reload(), list.reload()]);
  });
  return (
    <Shell width="wide" title={b?.name ?? 'Batch'}>
      <PageTitle
        back={{ to: on('/teach/batches'), label: 'Batches' }}
        note={b && [b.courseName ?? 'Any course', `${day(b.startsOn)} to ${day(b.endsOn)}`, b.archived ? 'archived' : b.ended ? 'ended' : b.week ? `week ${b.week} of 13` : 'not started', plural(b.students, 'student')].join(' · ')}
        actions={b && (
          <>
            <LinkButton variant="secondary" to={on(`/teach/students?batch=${b.id}`)}>See the students</LinkButton>
            {list.data?.canEdit && <Menu label="More" items={[
              { label: 'Edit', onSelect: () => setEditing(true) },
              b.archived ? { label: 'Bring back', onSelect: () => patch(false) } : { label: 'Archive', onSelect: () => void ask({ title: `Archive ${b.name}?`, body: 'It moves out of the way and its class link closes. Students keep what they have done.', action: 'Archive' }).then((yes) => yes && patch(true)) },
              b.students + b.waiting === 0 && { label: 'Delete', danger: true, onSelect: () => void ask({ title: `Delete ${b.name}?`, action: 'Delete', danger: true }).then((yes) => yes && go.run(async () => { await api.delete(on(`/teach/batches/${id}`)); await list.reload(); navigate(on('/teach/batches'), { replace: true }); })) },
            ]} />}
          </>
        )}
      >
        {b?.name ?? 'Batch'}
      </PageTitle>
      <Wrong className="mt-3">{go.problem}</Wrong>
      {pending(answer) ?? <Content d={answer.data!} answer={answer} />}
      <Stale problem={b ? answer.problem : null} />
      {editing && b && <BatchForm batch={b} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); void answer.reload(); void list.reload(); }} />}
    </Shell>
  );
}

function Content({ d, answer }: { d: BatchDetail; answer: Answer<BatchDetail> }) {
  const { batch: b } = d;
  const week = d.weeks.find((w) => w.week === b.week);
  const [round, setRound] = useState<'' | 'technical' | 'core' | 'hr'>('');

  const scored = d.students.flatMap((s) => (s.average === null ? [] : [s.average]));
  const avg = scored.length ? Math.round(scored.reduce((n, x) => n + x, 0) / scored.length) : null;
  const activeCount = d.students.filter((s) => s.status === 'active').length;
  const weakTopics = d.topics.filter((t) => t.tried > 0 && t.weak >= t.tried / 2);
  const benchGains = d.students.flatMap((s) => (s.benchmarks.length >= 2 ? [s.benchmarks[s.benchmarks.length - 1]!.percent - s.benchmarks[0]!.percent] : []));
  const avgGain = benchGains.length ? Math.round(benchGains.reduce((n, x) => n + x, 0) / benchGains.length) : null;
  const hasBenchmarks = d.students.some((s) => s.benchmarks.length > 0);

  return (
    <>
      <div className="settle settle-1 mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          label="Students"
          value={b.students}
          badge={b.waiting > 0 ? `${b.waiting} waiting` : `${activeCount} active`}
          tone="blue"
          note={b.week ? `Week ${b.week} of 13` : b.ended ? 'Batch ended' : `Starts ${day(b.startsOn)}`}
          progress={b.week ? { value: b.week, max: 13, caption: `${Math.round((b.week / 13) * 100)}% through course` } : undefined}
        />
        <KpiCard
          label="Batch average"
          value={avg === null ? '—' : `${avg}%`}
          badge={`${scored.length} scored`}
          tone={avg !== null && avg >= 65 ? 'emerald' : 'violet'}
          note="Mean of student interview averages"
          progress={avg !== null ? { value: avg, max: 100, caption: '65% benchmark for ready' } : undefined}
        />
        <KpiCard
          label="Class weak topics"
          value={weakTopics.length}
          badge={`of ${d.topics.length}`}
          tone={weakTopics.length > 0 ? 'amber' : 'emerald'}
          note={weakTopics.length > 0 ? 'Half or more of tried students need work' : 'No widespread weak topic'}
        />
        <KpiCard
          label="Progress tests"
          value={avgGain === null ? (hasBenchmarks ? `${d.students.filter((s) => s.benchmarks.length > 0).length}` : '—') : `${avgGain > 0 ? '+' : ''}${avgGain} pts`}
          badge={avgGain !== null ? 'Avg change' : 'Benchmarks'}
          tone={avgGain !== null && avgGain >= 0 ? 'emerald' : 'cyan'}
          note={avgGain !== null ? `Across ${plural(benchGains.length, 'student')} with 2+ tests` : hasBenchmarks ? 'First progress test recorded' : 'Weeks 1, 7 and 13'}
        />
      </div>

      {!b.ended && !b.archived && <ClassLink b={b} onChange={(batch) => answer.set((x) => ({ ...x, batch: { ...x.batch, joinCode: batch.joinCode } }))} />}

      {week && (
        <Section title={`This week: ${week.title.charAt(0).toLowerCase()}${week.title.slice(1)}`}>
          <div className="rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)]">
            {week.topics.length ? (
              <ul className="divide-y divide-border text-[14px]">
                {d.topics.filter((t) => week.topics.includes(t.id)).map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="text-[14.5px] font-medium text-white">{sentence(t.name)}</span>
                      {t.safety && <SafetyPill />}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[13px] text-calm">
                      <span className="tnum">{t.tried} of {b.students} tried</span>
                      <span className="tnum">{t.read} read lesson</span>
                      {t.weak > 0 && <Pill tone="amber">{t.weak} need work</Pill>}
                      {t.percent !== null && (
                        <div className="flex w-28 items-center gap-2">
                          <SegmentedBar value={t.percent} max={100} segments={5} tone={t.percent >= 70 ? 'emerald' : t.percent >= 50 ? 'blue' : 'amber'} label={t.name} className="flex-1" />
                          <span className="tnum w-8 text-right font-semibold text-white">{t.percent}%</span>
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <Quiet>No new topics this week. Interviews go back to what each student finds hardest.</Quiet>}
          </div>
        </Section>
      )}

      <Section
        title="Everyone, topic by topic"
        note="Latest mastery score per topic. Italicised numbers are based on fewer than three answers."
        action={<Select aria-label="Which round" value={round} onChange={(e) => setRound(e.target.value as typeof round)}><option value="">All rounds</option>{(['technical', 'core', 'hr'] as const).map((r) => <option key={r} value={r}>{ROUND[r]}</option>)}</Select>}
      >
        {d.students.length ? (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-2 text-[12px] text-calm">
              <span className="mr-1 font-medium">Legend:</span>
              <span className={cn('rounded px-2 py-0.5 font-medium', TONE.emerald.soft, TONE.emerald.text)}>75–100% Strong</span>
              <span className={cn('rounded px-2 py-0.5 font-medium', TONE.blue.soft, TONE.blue.text)}>60–74% Good</span>
              <span className={cn('rounded px-2 py-0.5 font-medium', TONE.amber.soft, TONE.amber.text)}>40–59% Building</span>
              <span className={cn('rounded px-2 py-0.5 font-medium', TONE.rose.soft, TONE.rose.text)}>&lt; 40% Weak</span>
              <span className="rounded border border-border bg-primary px-2 py-0.5 text-calm-faint">Empty · Not asked</span>
            </div>
            <Grid d={d} round={round} showBenchmarks={hasBenchmarks} />
          </>
        ) : <Quiet>Nobody is in this batch yet.</Quiet>}
      </Section>
    </>
  );
}

function ClassLink({ b, onChange }: { b: BatchView; onChange: (b: BatchView) => void }) {
  const { on } = useInstitute();
  const go = useAction();
  const ask = useConfirm();
  const [big, setBig] = useState(false);
  const act = (action: 'open' | 'close' | 'replace') => void go.run(async () => onChange((await api.post<{ batch: BatchView }>(on(`/teach/batches/${b.id}/link`), { action })).batch));
  const link = `${location.origin}/class#${b.joinCode}`;
  const code = b.joinCode ? `${b.joinCode.slice(0, 4)} ${b.joinCode.slice(4)}` : '';
  if (!b.joinCode) {
    return (
      <Section title="Class link" note="One link or QR code for the whole room. Everyone who uses it waits until you let them in.">
        <Button variant="secondary" loading={go.busy} onClick={() => act('open')}>Open a class link</Button>
        <Wrong className="mt-2">{go.problem}</Wrong>
      </Section>
    );
  }
  return (
    <div className="stage settle settle-1 mt-6 flex flex-wrap items-center gap-x-8 gap-y-5 rounded-[14px] p-5 sm:p-6">
      <button type="button" onClick={() => setBig(true)} aria-label="Show the QR code large" className="rounded-lg"><Qr text={link} label={`QR code to join ${b.name}`} className="w-28 rounded-lg" /></button>
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="text-[17px] font-semibold">The class link is open</h2>
        <p className="mt-1 max-w-[52ch] text-[14px] leading-[1.5] text-calm">Students scan this, or go to {location.host}/join and type <span className="whitespace-nowrap font-mono text-[15px] tracking-[0.08em] text-white">{code}</span>. You let each one in.{b.waiting > 0 && <> <Link to={on(`/teach/students?batch=${b.id}&show=requested`)} className="font-semibold text-white underline underline-offset-4">{plural(b.waiting, 'person is', 'people are')} waiting.</Link></>}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setBig(true)}>Show it to the class</Button>
          <CopyButton text={link} label="Copy link" />
          <Button size="sm" variant="ghost" loading={go.busy} onClick={() => act('close')}>Close it</Button>
          <Button size="sm" variant="ghost" disabled={go.busy} onClick={() => void ask({ title: 'Replace the class link?', body: 'The present link and QR code stop working. Do this if it has been passed around.', action: 'Replace it' }).then((yes) => yes && act('replace'))}>Replace it</Button>
        </div>
        <Wrong className="mt-2">{go.problem}</Wrong>
      </div>
      <Modal open={big} onClose={() => setBig(false)} title={`Join ${b.name}`} size="md">
        <div className="flex flex-col items-center pb-3 text-center">
          <Qr text={link} label={`QR code to join ${b.name}`} className="w-full max-w-[340px] rounded-[10px]" />
          <p className="mt-5 text-[16px] text-calm">or go to <span className="text-white">{location.host}/join</span> and type</p>
          <p className="mt-1 font-mono text-[38px] font-semibold tracking-[0.12em]">{code}</p>
        </div>
      </Modal>
    </div>
  );
}

function Grid({ d, round, showBenchmarks }: { d: BatchDetail; round: string; showBenchmarks: boolean }) {
  const { on } = useInstitute();
  const topics = d.topics.filter((t) => !round || t.round === round);
  return (
    <div className="relative max-h-[70vh] overflow-auto rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
      <table className="border-separate border-spacing-[2px] text-[13px]">
        <thead>
          <tr>
            <th className="sticky left-0 top-0 z-20 min-w-[160px] bg-surface px-3 pb-2.5 pt-2 text-left align-bottom font-medium text-calm">Student</th>
            <th className="sticky top-0 z-10 bg-surface px-2 pb-2.5 text-right align-bottom font-medium text-calm">Avg</th>
            {showBenchmarks && <th className="sticky top-0 z-10 whitespace-nowrap bg-surface px-2 pb-2.5 text-right align-bottom font-medium text-calm">Progress test</th>}
            {topics.map((t) => (
              <th key={t.id} scope="col" className="sticky top-0 z-10 h-[150px] bg-surface px-0 pb-2 align-bottom font-normal">
                <span className={cn('mx-auto block max-h-[140px] w-10 overflow-hidden text-ellipsis whitespace-nowrap text-left [writing-mode:vertical-rl] rotate-180', t.weak > 0 && t.weak >= t.tried / 2 ? 'font-medium text-white' : 'text-calm')} title={`${sentence(t.name)}${t.safety ? ' (safety)' : ''}: ${t.percent === null ? 'nobody asked yet' : `${t.percent}% on average, ${t.weak} need work`}`}>{sentence(t.name)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" className="sticky left-0 z-10 border-b border-border bg-surface px-3 py-2 text-left font-semibold text-calm">Whole batch</th>
            <td className="border-b border-border bg-surface" />
            {showBenchmarks && <td className="border-b border-border bg-surface" />}
            {topics.map((t) => <Cell key={t.id} value={t.percent} title={`${sentence(t.name)}, whole batch: ${t.percent === null ? 'not asked yet' : `${t.percent}%`}`} />)}
          </tr>
          {d.students.map((s) => {
            const first = s.benchmarks[0];
            const last = s.benchmarks[s.benchmarks.length - 1];
            const delta = first && last && s.benchmarks.length >= 2 ? last.percent - first.percent : null;
            return (
              <tr key={s.id}>
                <th scope="row" className="sticky left-0 z-10 max-w-[190px] truncate bg-surface px-3 py-1.5 text-left font-medium text-white"><Link to={on(`/teach/students/${s.id}`)} className="underline-offset-4 hover:underline">{s.name}</Link></th>
                <td className="tnum bg-surface px-2 text-right font-medium text-calm">{s.average === null ? '—' : `${s.average}%`}</td>
                {showBenchmarks && (
                  <td className="tnum whitespace-nowrap bg-surface px-2 text-right text-[12px] text-calm">
                    {delta !== null ? (
                      <span className="inline-flex items-center gap-1">
                        <span>{first!.percent}→{last!.percent}%</span>
                        <span className={cn('inline-flex items-center font-semibold', delta > 0 ? 'text-success' : delta < 0 ? 'text-warning' : 'text-calm')}>
                          {delta > 0 ? <ArrowUpRight size={11} aria-hidden /> : delta < 0 ? <ArrowDownRight size={11} aria-hidden /> : null}
                          {delta > 0 ? `+${delta}` : delta}
                        </span>
                      </span>
                    ) : first ? `${first.percent}%` : '—'}
                  </td>
                )}
                {topics.map((t) => { const m = s.marks[t.id]; return <Cell key={t.id} value={m ? m[0] : null} faint={m ? m[1] < 3 : false} title={`${s.name}, ${sentence(t.name).toLowerCase()}: ${m ? `${m[0]}% over ${plural(m[1], 'answer')}` : 'not asked yet'}`} />; })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Semantic theme-aware heatmap cell with crisp WCAG contrast in both light and dark modes. */
const Cell = ({ value, title, faint }: { value: number | null; title: string; faint?: boolean }) => {
  const tone = value === null ? null : value >= 75 ? TONE.emerald : value >= 60 ? TONE.blue : value >= 40 ? TONE.amber : TONE.rose;
  return (
    <td
      title={title}
      className={cn(
        'tnum h-8 w-10 min-w-[40px] rounded-[5px] border text-center text-[12.5px]',
        tone ? `${tone.soft} ${tone.border} ${tone.text} font-semibold` : 'border-transparent bg-primary/60 text-calm-faint',
        faint && 'italic opacity-80',
      )}
    >
      {value === null ? <span className="sr-only">Not asked yet</span> : value}
    </td>
  );
};
