/** Real interviews and tests of this institute's students: company conversion, stage filters, and questions asked. */
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ChevronDown } from 'lucide-react';
import type { FieldOutcome, FieldStage, TeachFieldReport } from '../../../shared/views';
import { useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { PageTitle, Quiet, Section, Stale, day, pending, plural } from '../../components/parts';
import { OUTCOME, STAGE } from '../../components/field';
import { KpiCard, Pill, type Tone } from '../../components/visual';
import { Select } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useInstitute } from '../../lib/institute';

const OUTCOME_TONE: Record<FieldOutcome, Tone> = {
  selected: 'emerald',
  next: 'blue',
  not_selected: 'rose',
  waiting: 'slate',
};

export default function Asked() {
  const { on } = useInstitute();
  const list = useApi<{ reports: TeachFieldReport[] }>(on('/teach/field-reports'));
  const all = useMemo(() => list.data?.reports ?? [], [list.data]);
  const [company, setCompany] = useState('');
  const [stage, setStage] = useState<'' | FieldStage>('');

  const names = useMemo(() => [...new Set(all.map((r) => r.companyName))].sort(), [all]);
  const companyStats = useMemo(() => {
    const map = new Map<string, { name: string; total: number; progressed: number; selected: number; questions: number }>();
    for (const r of all) {
      const cur = map.get(r.companyName) ?? { name: r.companyName, total: 0, progressed: 0, selected: 0, questions: 0 };
      cur.total += 1;
      if (r.outcome === 'selected') { cur.selected += 1; cur.progressed += 1; }
      else if (r.outcome === 'next') cur.progressed += 1;
      cur.questions += r.questions.length;
      map.set(r.companyName, cur);
    }
    return [...map.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }, [all]);

  const shown = all.filter((r) => (!company || r.companyName === company) && (!stage || r.stage === stage));
  const n = (o: FieldOutcome) => shown.filter((r) => r.outcome === o).length;
  const decided = n('selected') + n('next') + n('not_selected');
  const advanceRate = decided > 0 ? Math.round(((n('selected') + n('next')) / decided) * 100) : null;
  const totalQuestions = shown.reduce((s, r) => s + r.questions.length, 0);

  return (
    <Shell width="wide" title="Real interviews">
      <PageTitle
        note="What your students were asked in real company tests and interviews, and how each stage went."
        actions={
          all.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {names.length > 1 && (
                <Select aria-label="Which company" value={company} onChange={(e) => setCompany(e.target.value)}>
                  <option value="">All companies</option>
                  {names.map((x) => <option key={x} value={x}>{x}</option>)}
                </Select>
              )}
              <Select aria-label="Which stage" value={stage} onChange={(e) => setStage(e.target.value as '' | FieldStage)}>
                <option value="">All stages</option>
                {(Object.entries(STAGE) as Array<[FieldStage, string]>).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </div>
          )
        }
      >
        Real interviews
      </PageTitle>
      {pending(list) ?? (all.length ? (
        <>
          <div className="settle settle-1 mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard
              label="Reports logged"
              value={shown.length}
              badge={plural(new Set(shown.map((r) => r.student.id)).size, 'student')}
              tone="blue"
              note={`${plural(totalQuestions, 'real question')} captured`}
            />
            <KpiCard
              label="Selected"
              value={n('selected')}
              badge={advanceRate !== null ? `${advanceRate}% advanced` : 'Outcomes'}
              tone="emerald"
              note={`${n('next')} through to next step`}
              progress={decided > 0 ? { value: n('selected') + n('next'), max: decided, caption: `${n('selected') + n('next')} of ${decided} decided` } : undefined}
            />
            <KpiCard
              label="Not selected"
              value={n('not_selected')}
              badge="Review"
              tone="rose"
              note="Check questions for class prep"
            />
            <KpiCard
              label="No result yet"
              value={n('waiting')}
              badge="Pending"
              tone="slate"
              note="Follow up with students"
            />
          </div>

          {companyStats.length > 1 && (
            <Section title="By company" note="Click a company to filter the reports below.">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {companyStats.map((c) => {
                  const active = company === c.name;
                  return (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => setCompany(active ? '' : c.name)}
                      className={cn(
                        'flex flex-col rounded-[14px] border p-4 text-left shadow-[var(--lift)] transition-colors',
                        active ? 'border-accent bg-surface ring-1 ring-accent/40' : 'border-border bg-surface hover:border-border-strong',
                      )}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[14.5px] font-semibold text-white">{c.name}</span>
                        <span className="tnum shrink-0 text-[13px] font-semibold text-calm">{c.total}</span>
                      </div>
                      <p className="mt-1 text-[12.5px] text-calm">
                        {c.selected > 0 ? `${c.selected} selected` : c.progressed > 0 ? `${c.progressed} advanced` : 'No selections yet'} · {plural(c.questions, 'question')}
                      </p>
                    </button>
                  );
                })}
              </div>
            </Section>
          )}

          <Section title="Newest first">
            {shown.length ? (
              <div className="space-y-2.5">
                {shown.map((r) => (
                  <details key={r.id} className="group overflow-hidden rounded-[14px] border border-border bg-surface shadow-[var(--lift)]">
                    <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5 transition-colors hover:bg-primary/40">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="text-[15px] font-semibold text-white">{r.student.name}</span>
                        <span className="text-[14px] text-calm">· {r.companyName}</span>
                        <Pill tone="slate">{STAGE[r.stage]}</Pill>
                      </div>
                      <div className="flex items-center gap-2.5 text-[13px] text-calm">
                        <Pill tone={OUTCOME_TONE[r.outcome]}>{OUTCOME[r.outcome]}</Pill>
                        <span className="tnum">{day(r.heldOn)}</span>
                        <span className="tnum text-calm-faint">{plural(r.questions.length, 'question')}</span>
                        <ChevronDown size={15} className="text-calm transition-transform group-open:rotate-180" aria-hidden />
                      </div>
                    </summary>
                    <div className="border-t border-border bg-primary/30 px-4 py-4">
                      {r.questions.length > 0 ? (
                        <div>
                          <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-calm-faint">Questions asked</p>
                          <ol className="mt-2 max-w-[72ch] list-decimal space-y-1.5 pl-5 text-[14.5px] leading-[1.55] text-white marker:text-calm-faint">
                            {r.questions.map((q) => <li key={q}>{q}</li>)}
                          </ol>
                        </div>
                      ) : (
                        <p className="text-[13.5px] text-calm">No specific questions were recorded.</p>
                      )}
                      {r.notes && <p className="mt-3 max-w-[68ch] whitespace-pre-line text-[14px] leading-[1.55] text-calm">{r.notes}</p>}
                      <Link to={on(`/teach/students/${r.student.id}`)} className="mt-3 inline-block text-[13.5px] font-semibold text-white underline underline-offset-4">Open student profile</Link>
                    </div>
                  </details>
                ))}
              </div>
            ) : (
              <Quiet>No reports match the selected filters.</Quiet>
            )}
          </Section>
        </>
      ) : <Quiet className="mt-8">Nothing yet. Students find this under Reports, Real interviews. The questions they write down go to the NERV reviewer, without a name, and from there into the company rooms.</Quiet>)}
      <Stale problem={list.data ? list.problem : null} />
    </Shell>
  );
}
