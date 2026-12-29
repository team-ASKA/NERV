/** Real interviews and tests of this institute's students: how they went, and what was asked. */
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { TeachFieldReport } from '../../../shared/views';
import { useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { Figures, PageTitle, Quiet, Rows, Section, Stale, day, pending, plural } from '../../components/parts';
import { OUTCOME, STAGE } from '../../components/field';
import { Select } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useInstitute } from '../../lib/institute';

export default function Asked() {
  const { on } = useInstitute();
  const list = useApi<{ reports: TeachFieldReport[] }>(on('/teach/field-reports'));
  const all = useMemo(() => list.data?.reports ?? [], [list.data]);
  const [company, setCompany] = useState('');
  const names = [...new Set(all.map((r) => r.companyName))].sort();
  const shown = all.filter((r) => !company || r.companyName === company);
  const n = (o: TeachFieldReport['outcome']) => shown.filter((r) => r.outcome === o).length;
  return (
    <Shell width="wide" title="Real interviews">
      <PageTitle
        note="What your students were asked in real tests and interviews, and how it went. Ask them to write it down the same day."
        actions={names.length > 1 && <Select aria-label="Which company" value={company} onChange={(e) => setCompany(e.target.value)}><option value="">All companies</option>{names.map((x) => <option key={x} value={x}>{x}</option>)}</Select>}
      >
        Real interviews
      </PageTitle>
      {pending(list) ?? (all.length ? (
        <>
          <Figures className="settle settle-1 mt-6" items={[
            { label: 'Reported', value: shown.length, note: plural(new Set(shown.map((r) => r.student.id)).size, 'student') },
            { label: 'Selected', value: n('selected') }, { label: 'Next step', value: n('next') }, { label: 'Not selected', value: n('not_selected') }, { label: 'No result yet', value: n('waiting') },
          ]} />
          <Section title="Newest first">
            <Rows>
              {shown.map((r) => (
                <li key={r.id} className="py-4">
                  <details>
                    <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <span className="text-[15px] font-medium">{r.student.name}<span className="font-normal text-calm">, {r.companyName}, {STAGE[r.stage].toLowerCase()}</span></span>
                      <span className="text-[14px] text-calm"><span className={cn(r.outcome === 'selected' && 'text-success')}>{OUTCOME[r.outcome]}</span>, {day(r.heldOn)}, {plural(r.questions.length, 'question')}</span>
                    </summary>
                    {r.questions.length > 0 && <ol className="mt-3 max-w-[70ch] list-decimal space-y-1.5 pl-6 text-[15px] leading-[1.5] marker:text-calm-faint">{r.questions.map((q) => <li key={q}>{q}</li>)}</ol>}
                    {r.notes && <p className="mt-3 max-w-[66ch] whitespace-pre-line text-[14px] leading-[1.55] text-calm">{r.notes}</p>}
                    <Link to={on(`/teach/students/${r.student.id}`)} className="mt-3 inline-block text-[14px] text-white underline underline-offset-4">Open the student</Link>
                  </details>
                </li>
              ))}
            </Rows>
          </Section>
        </>
      ) : <Quiet className="mt-8">Nothing yet. Students find this under Reports, Real interviews. The questions they write down go to the NERV reviewer, without a name, and from there into the company rooms.</Quiet>)}
      <Stale problem={list.data ? list.problem : null} />
    </Shell>
  );
}
