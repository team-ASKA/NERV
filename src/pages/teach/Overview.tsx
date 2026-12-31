/** The institute at a glance: who needs something, how the batches are doing, what is weak. */
import { useState } from 'react';
import { Link } from 'react-router';
import type { TeachOverview } from '../../../shared/views';
import { api, words } from '../../api/client';
import { useApi } from '../../api/useApi';
import { BarChart } from '../../components/charts';
import { Shell } from '../../components/Shell';
import { Figures, LinkButton, Meter, PageTitle, Quiet, READY, Rows, Section, Stage, Stale, day, missingWords, pending, plural, sentence, textLink } from '../../components/parts';
import { ArtIcon } from '../../components/visual';
import { Button, useToast } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useInstitute } from '../../lib/institute';
import { BatchSelect, attention, useBatches } from './shared';

const FIRST = 8;

export default function Overview() {
  const { on } = useInstitute();
  const [batch, setBatch] = useState('');
  const batches = useBatches();
  const answer = useApi<TeachOverview>(on(`/teach/overview${batch ? `?batch=${batch}` : ''}`));
  const d = answer.data;
  return (
    <Shell width="wide" title="Overview">
      <PageTitle
        note={d && !d.seesAll ? 'You see the batches you teach.' : undefined}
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
  const [busy, setBusy] = useState<string | null>(null);
  const nameOf = (id: string | null) => d.batches.find((b) => b.id === id)?.name;
  const weak = [...d.topics].filter((t) => t.weak > 0).sort((a, b) => Number(b.safety && b.weak > 0) - Number(a.safety && a.weak > 0) || b.weak / b.students - a.weak / a.students || a.percent - b.percent).slice(0, 6);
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
      <Figures className="settle settle-1 mt-6" items={[
        { label: 'Students', value: d.totals.students, note: d.totals.invited ? `${d.totals.invited} not joined yet` : `${d.seats.limit - d.seats.used} places left` },
        { label: 'Active this week', value: d.totals.activeThisWeek, note: d.totals.students ? `${Math.round((d.totals.activeThisWeek / d.totals.students) * 100)}% of them` : undefined },
        { label: 'Average score', value: d.totals.average === null ? 'None yet' : `${d.totals.average}%`, note: 'Last five interviews each' },
        { label: 'Interviews', value: d.totals.interviews.toLocaleString('en-IN') },
      ]} />

      <Section title={d.attention.length ? `Needs you (${d.attention.length})` : 'Needs you'}>
        {d.attention.length ? (
          <>
            <Rows>
              {(all ? d.attention : d.attention.slice(0, FIRST)).map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-4 hover:bg-white/[0.03]">
                  <Link to={on(`/teach/students/${a.id}`)} className="min-w-0 flex-1 py-3">
                    <span className="block text-[15px] font-medium">{a.name}</span>
                    <span className="block text-[14px] text-calm">{attention(a.reason, a.days)}{!batch && nameOf(a.batchId) && d.batches.length > 1 && `, ${nameOf(a.batchId)}`}</span>
                  </Link>
                  {a.reason === 'approve' && <Button size="sm" loading={busy === a.id} disabled={busy !== null} onClick={() => void approve(a.id, a.name)}>Let them in</Button>}
                </li>
              ))}
            </Rows>
            {d.attention.length > FIRST && <button type="button" className={`${textLink} mt-3`} onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${d.attention.length}`}</button>}
          </>
        ) : <Quiet>Nobody right now. People waiting to join, unsafe answers and students who go quiet appear here.</Quiet>}
      </Section>

      {d.readiness.length > 0 && (
        <Section title="Who is ready" note="Ready means: ten interviews or more, 65% on average and in full interviews, and no unsafe answer or weak safety topic left. It is about practice here, and promises nothing about a company.">
          <div className="grid gap-x-8 gap-y-6 border-t border-white/10 pt-5 sm:grid-cols-2 lg:grid-cols-4">
            {(['ready', 'on_the_way', 'stuck', 'early'] as const).map((k) => {
              const own = d.readiness.filter((r) => r.ready.state === k);
              return (
                <div key={k}>
                  <h3 className={cn('text-[15px] font-semibold', READY[k].className)}>{READY[k].label} <span className="tnum">{own.length}</span></h3>
                  <p className="mt-0.5 text-[13px] leading-[1.45] text-calm">{READY[k].note}</p>
                  <ul className="mt-2.5 space-y-1 text-[14px]">
                    {own.slice(0, 5).map((r) => <li key={r.id} className="flex justify-between gap-3"><Link to={on(`/teach/students/${r.id}`)} title={r.ready.missing.length ? `Still missing: ${missingWords(r.ready.missing)}` : undefined} className="min-w-0 truncate underline-offset-4 hover:underline">{r.name}</Link><span className="tnum shrink-0 text-calm">{r.average === null ? '' : `${r.average}%`}</span></li>)}
                  </ul>
                  {own.length > 5 && <Link to={on(`/teach/students${k === 'ready' || k === 'stuck' ? `?show=${k}` : ''}`)} className={cn(textLink, 'mt-2 inline-block !text-[13px]')}>and {own.length - 5} more</Link>}
                </div>
              );
            })}
          </div>
        </Section>
      )}

      <Section title="Students practising each day" note="The last two weeks.">
        <BarChart name="Students practising" points={d.activity.map((a) => ({ key: a.day, label: day(a.day), value: a.students, note: `${plural(a.interviews, 'interview')}, ${plural(a.practice, 'practice answer')}` }))} />
      </Section>

      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        <Section className="" title="What the whole class misses" action={<Link to={on('/teach/tests')} className={textLink}>Written test</Link>} note="In interviews. Share of students who need work on each. Safety topics come first.">
          {weak.length ? (
            <Rows>
              {weak.map((t) => (
                <li key={t.id} className="py-3">
                  <p className="text-[15px]">{sentence(t.name)}{t.safety && <span className="text-[13px] text-calm"> (safety)</span>}</p>
                  <div className="mt-1.5 flex items-center gap-3">
                    <Meter percent={Math.round((t.weak / t.students) * 100)} label={`Need work on ${t.name}`} className="flex-1" />
                    <span className="tnum w-20 shrink-0 text-right text-[13px] text-calm">{t.weak} of {t.students}</span>
                  </div>
                </li>
              ))}
            </Rows>
          ) : <Quiet>Nothing stands out yet. A topic is judged after a few answers.</Quiet>}
        </Section>
        <Section className="" title="Batches" action={<Link to={on('/teach/batches')} className={textLink}>All batches</Link>}>
          {d.batches.length ? (
            <Rows>
              {d.batches.map((b) => (
                <li key={b.id}>
                  <Link to={on(`/teach/batches/${b.id}`)} className="flex items-center justify-between gap-4 py-3 hover:bg-white/[0.03]">
                    <span className="min-w-0">
                      <span className="block text-[15px] font-medium">{b.name}</span>
                      <span className="block text-[13px] text-calm">{b.week ? `Week ${b.week} of 13` : `Starts ${day(b.startsOn)}`}, {b.activeThisWeek} of {b.students} active this week{b.waiting > 0 && `, ${b.waiting} waiting`}</span>
                    </span>
                    <span className="tnum text-[15px] font-semibold">{b.average === null ? '' : `${b.average}%`}</span>
                  </Link>
                </li>
              ))}
            </Rows>
          ) : <Quiet>No batches yet.</Quiet>}
        </Section>
      </div>
    </>
  );
}
