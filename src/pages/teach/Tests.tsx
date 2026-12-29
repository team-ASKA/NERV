/** The written test for a class: what all of them miss, and where each one stands. */
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { SUBJECT_NAME, SUBJECTS } from '../../../shared/cet/papers';
import type { TeachCet } from '../../../shared/views';
import { useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { Figures, LinkButton, Meter, PageTitle, Quiet, Rows, Section, Stale, day, pending, plural, tableHead } from '../../components/parts';
import { Select } from '../../components/ui';
import { useInstitute } from '../../lib/institute';
import { BatchSelect, useBatches } from './shared';

export default function Tests() {
  const { on } = useInstitute();
  const [batch, setBatch] = useState('');
  const batches = useBatches();
  const view = useApi<TeachCet>(on(`/teach/cet${batch ? `?batch=${batch}` : ''}`));
  return (
    <Shell width="wide" title="Written tests">
      <PageTitle
        note="IMU-CET and the tests companies hold before they interview. A topic counts by the last answer to each question, so a mistake put right is no longer one."
        actions={<>{(batches.data?.batches.length ?? 0) > 1 && <BatchSelect aria-label="Which batch" none="All batches" batches={batches.data?.batches} value={batch} onChange={(e) => setBatch(e.target.value)} />}<LinkButton variant="secondary" to={on('/teach/work')}>Set a test</LinkButton></>}
      >
        Written tests
      </PageTitle>
      {pending(view) ?? <Content d={view.data!} />}
      <Stale problem={view.data ? view.problem : null} />
    </Shell>
  );
}

function Content({ d }: { d: TeachCet }) {
  const { on } = useInstitute();
  const [subject, setSubject] = useState('');
  const [order, setOrder] = useState<'name' | 'low'>('name');
  const papers = d.students.map((s) => s.papers.filter((p) => p.kind === 'paper' && p.percent !== null && p.answered * 4 >= p.size));
  const latest = papers.flatMap((p) => (p[0] ? [p[0].percent!] : []));
  // A topic only a few have met says more about those few than about the class.
  const enough = Math.min(3, Math.max(1, Math.ceil(d.students.length / 4)));
  const topics = d.topics.filter((t) => t.percent !== null && t.students >= enough && (!subject || t.subject === subject)).sort((a, b) => a.percent! - b.percent!).slice(0, 8);
  const students = useMemo(() => (order === 'name' ? d.students : [...d.students].sort((a, b) => (a.share ?? 101) - (b.share ?? 101))), [d.students, order]);
  if (!d.students.length) return <Quiet className="mt-8">Nobody is here yet. Students appear once they have joined.</Quiet>;
  return (
    <>
      <Figures className="settle settle-1 mt-6" items={[
        { label: 'Have taken a paper', value: latest.length, note: `of ${plural(d.students.length, 'student')}` },
        { label: 'Average, latest papers', value: latest.length ? `${Math.round(latest.reduce((a, b) => a + b, 0) / latest.length)}%` : 'None yet', note: 'After wrong answers are taken off' },
        { label: 'Have practised topics', value: d.students.filter((s) => s.met > 0).length },
      ]} />
      <Section
        title="What the class gets wrong"
        note="Share of right answers on each topic, lowest first. Teach these to everyone together."
        action={<Select aria-label="Which subject" value={subject} onChange={(e) => setSubject(e.target.value)}><option value="">All subjects</option>{SUBJECTS.map((s) => <option key={s} value={s}>{SUBJECT_NAME[s]}</option>)}</Select>}
      >
        {topics.length ? (
          <Rows>
            {topics.map((t) => (
              <li key={t.id} className="py-3">
                <p className="flex flex-wrap justify-between gap-x-4 text-[15px]"><span>{t.name}<span className="text-[13px] text-calm">, {SUBJECT_NAME[t.subject]}</span></span><span className="tnum text-[13px] text-calm">{t.weak > 0 ? `${t.weak} of ${plural(t.students, 'student')} weak` : `${plural(t.students, 'student')} tried it`}</span></p>
                <Meter percent={t.percent} label={`Right answers on ${t.name}`} className="mt-1.5" />
              </li>
            ))}
          </Rows>
        ) : <Quiet>Nothing to compare yet. A topic appears when {plural(enough, 'student has', 'students have')} answered on it.</Quiet>}
      </Section>
      {d.missed.length > 0 && (
        <Section title="Questions most of them miss" note="Go through these on the board. If the answer shown looks wrong to you, tell the NERV reviewer.">
          <Rows>
            {d.missed.map((q) => (
              <li key={q.id} className="py-3.5">
                <p className="max-w-[70ch] whitespace-pre-line text-[15px] leading-[1.5]">{q.text}</p>
                <p className="mt-1 text-[14px] text-calm">Right answer: <span className="text-white">{q.right}</span><span className="tnum">. {q.wrong} of {q.tried} got it wrong</span></p>
              </li>
            ))}
          </Rows>
        </Section>
      )}
      <Section title="Each student" action={<Select aria-label="Order" value={order} onChange={(e) => setOrder(e.target.value as typeof order)}><option value="name">By name</option><option value="low">Lowest first</option></Select>}>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[340px] text-[14px]">
            <thead><tr className={tableHead}><th className="py-2.5 pr-4 font-normal">Student</th><th className="py-2.5 pr-4 font-normal">Latest paper</th><th className="hidden py-2.5 pr-4 text-right font-normal sm:table-cell">Papers</th><th className="py-2.5 pr-4 text-right font-normal">Right, all topics</th><th className="hidden py-2.5 font-normal lg:table-cell">Weak topics</th></tr></thead>
            <tbody>
              {students.map((s) => {
                const own = papers[d.students.indexOf(s)]!;
                return (
                  <tr key={s.id} className="border-b border-white/[0.07] align-top">
                    <th scope="row" className="py-3 pr-4 text-left text-[15px] font-medium"><Link to={on(`/teach/students/${s.id}`)} className="underline-offset-4 hover:underline">{s.name}</Link></th>
                    <td className="py-3 pr-4">{own[0] ? <Link to={on(`/teach/tests/${own[0].id}`)} className="tnum underline-offset-4 hover:underline">{own[0].percent}%<span className="block text-[13px] text-calm">{own[0].name}, {day(own[0].date)}</span></Link> : <span className="text-calm-faint">None</span>}</td>
                    <td className="tnum hidden py-3 pr-4 text-right sm:table-cell">{own.length}</td>
                    <td className="tnum py-3 pr-4 text-right">{s.share === null ? <span className="text-calm-faint">None</span> : <>{s.share}%<span className="block text-[13px] text-calm">of {s.met}</span></>}</td>
                    <td className="hidden max-w-[300px] py-3 text-calm lg:table-cell">{s.weak.join(', ')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  );
}
