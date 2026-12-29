/** What the AI and the voice cost, day by day and institute by institute. */
import { useState } from 'react';
import type { UsageView } from '../../../shared/views';
import { useApi } from '../../api/useApi';
import { BarChart } from '../../components/charts';
import { Shell } from '../../components/Shell';
import { Figures, PageTitle, Quiet, Section, Stale, day, pending, tableHead, today } from '../../components/parts';
import { Select } from '../../components/ui';

const rupees = (n: number) => `₹${n.toLocaleString('en-IN', n < 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`;
const RANGES = { 6: 'Last 7 days', 29: 'Last 30 days', 91: 'Last 13 weeks' } as const;

export default function Usage() {
  const [back, setBack] = useState(29);
  const from = today(-back);
  const to = today();
  const answer = useApi<UsageView>(`/admin/usage?from=${from}&to=${to}`);
  const u = answer.data;
  const students = u?.institutes.reduce((n, i) => n + i.students, 0) ?? 0;
  const interviews = u?.institutes.reduce((n, i) => n + i.interviews, 0) ?? 0;
  const spent = new Map(u?.days.map((d) => [d.day, d.rupees]));
  const days = Array.from({ length: back + 1 }, (_, i) => today(i - back));
  return (
    <Shell width="wide" title="Usage">
      <PageTitle note="Worked out from what was used and the providers’ list prices. Your bill can differ a little." actions={<Select aria-label="Days" value={back} onChange={(e) => setBack(Number(e.target.value))}>{Object.entries(RANGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}>Usage and cost</PageTitle>
      {pending(answer) ?? (
        <>
          <Figures className="settle settle-1 mt-6" items={[
            { label: 'Cost', value: rupees(u!.rupees) },
            { label: 'For each interview', value: interviews ? rupees(u!.rupees / interviews) : 'n/a', note: `${interviews.toLocaleString('en-IN')} marked` },
            { label: 'For each student', value: students ? rupees(u!.rupees / students) : 'n/a', note: `${students.toLocaleString('en-IN')} practised` },
            { label: 'Spoken by the interviewer', value: rupees(u!.parts.voice), note: `${Math.round(u!.totals.letters / 1000).toLocaleString('en-IN')} thousand letters` },
            { label: 'Listening', value: rupees(u!.parts.hearing), note: `${Math.round(u!.totals.seconds / 60).toLocaleString('en-IN')} minutes` },
            { label: 'Thinking and marking', value: rupees(u!.parts.model), note: `${(u!.totals.tokens / 1e6).toFixed(1)} million tokens` },
          ]} />
          <Section title="Cost by day">
            {u!.rupees > 0 ? <BarChart className="mt-4" name="Cost" points={days.map((d) => ({ key: d, label: day(d), value: spent.get(d) ?? 0 }))} format={rupees} /> : <Quiet>Nothing used in these days.</Quiet>}
          </Section>
          <Section title="By institute">
            {u!.institutes.length ? (
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[560px] text-[14px]">
                  <thead><tr className={tableHead}>{['Institute', 'Students', 'Interviews', 'Practice answers', 'Cost', 'Each student'].map((h, i) => <th key={h} scope="col" className={`py-2 font-normal ${i ? 'pl-4 text-right' : ''}`}>{h}</th>)}</tr></thead>
                  <tbody>
                    {u!.institutes.map((i) => (
                      <tr key={i.id ?? 'none'} className="border-b border-white/[0.07]">
                        <th scope="row" className="py-3 text-left font-medium">{i.name}</th>
                        {[i.students.toLocaleString('en-IN'), i.interviews.toLocaleString('en-IN'), i.practice.toLocaleString('en-IN'), rupees(i.rupees), i.students ? rupees(i.rupees / i.students) : 'n/a'].map((v, n) => <td key={n} className="tnum py-3 pl-4 text-right">{v}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Quiet>Nothing yet.</Quiet>}
          </Section>
        </>
      )}
      <Stale problem={u ? answer.problem : null} />
    </Shell>
  );
}
