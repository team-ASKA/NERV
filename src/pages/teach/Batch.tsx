/** One class: its link, what it is weak on, and every student against every topic. */
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { BatchDetail, BatchView } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi, type Answer } from '../../api/useApi';
import { Qr } from '../../components/Qr';
import { Shell } from '../../components/Shell';
import { CopyButton, LinkButton, PageTitle, Quiet, ROUND, Section, Stale, Wrong, day, pending, plural, sentence } from '../../components/parts';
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
        note={b && [b.courseName ?? 'Any course', `${day(b.startsOn)} to ${day(b.endsOn)}`, b.archived ? 'archived' : b.ended ? 'ended' : b.week ? `week ${b.week} of 13` : 'not started', plural(b.students, 'student')].join(', ')}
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
  return (
    <>
      {!b.ended && !b.archived && <ClassLink b={b} onChange={(batch) => answer.set((x) => ({ ...x, batch: { ...x.batch, joinCode: batch.joinCode } }))} />}
      {week && (
        <Section title={`This week: ${week.title.charAt(0).toLowerCase()}${week.title.slice(1)}`}>
          {week.topics.length ? (
            <ul className="divide-y divide-white/10 border-y border-white/10 text-[14px]">
              {d.topics.filter((t) => week.topics.includes(t.id)).map((t) => <li key={t.id} className="flex flex-wrap justify-between gap-x-6 py-2.5"><span className="text-[15px]">{sentence(t.name)}</span><span className="text-calm">{t.tried} of {b.students} tried it, {t.read} read the lesson{t.weak > 0 && <span className="text-warning">, {t.weak} need work</span>}</span></li>)}
            </ul>
          ) : <Quiet>No new topics this week. Interviews go back to what each student finds hardest.</Quiet>}
        </Section>
      )}
      <Section
        title="Everyone, topic by topic"
        note="The share of marks earned lately. Brighter is stronger, and empty means not asked yet."
        action={<Select aria-label="Which round" value={round} onChange={(e) => setRound(e.target.value as typeof round)}><option value="">All rounds</option>{(['technical', 'core', 'hr'] as const).map((r) => <option key={r} value={r}>{ROUND[r]}</option>)}</Select>}
      >
        {d.students.length ? <Grid d={d} round={round} /> : <Quiet>Nobody is in this batch yet.</Quiet>}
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

/** One white, from faint to full. The number is in the cell, so the shade is never alone. */
const shade = (percent: number) => 0.06 + (percent / 100) * 0.84;

function Grid({ d, round }: { d: BatchDetail; round: string }) {
  const { on } = useInstitute();
  const topics = d.topics.filter((t) => !round || t.round === round);
  return (
    <div className="relative max-h-[70vh] overflow-auto rounded-[10px] border border-white/10">
      <table className="border-separate border-spacing-[2px] text-[13px]">
        <thead>
          <tr>
            <th className="sticky left-0 top-0 z-20 min-w-[150px] bg-primary px-3 pb-2 text-left align-bottom font-normal text-calm">Student</th>
            <th className="sticky top-0 z-10 bg-primary px-2 pb-2 text-right align-bottom font-normal text-calm">Average</th>
            {topics.map((t) => (
              <th key={t.id} scope="col" className="sticky top-0 z-10 h-[150px] bg-primary px-0 pb-2 align-bottom font-normal">
                <span className={cn('mx-auto block max-h-[140px] w-10 overflow-hidden text-ellipsis whitespace-nowrap text-left [writing-mode:vertical-rl] rotate-180', t.weak > 0 && t.weak >= t.tried / 2 ? 'text-white' : 'text-calm')} title={`${sentence(t.name)}${t.safety ? ' (safety)' : ''}: ${t.percent === null ? 'nobody asked yet' : `${t.percent}% on average, ${t.weak} need work`}`}>{sentence(t.name)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" className="sticky left-0 z-10 bg-primary px-3 py-1.5 text-left font-normal text-calm">Whole batch</th>
            <td />
            {topics.map((t) => <Cell key={t.id} value={t.percent} title={`${sentence(t.name)}, whole batch: ${t.percent === null ? 'not asked yet' : `${t.percent}%`}`} />)}
          </tr>
          {d.students.map((s) => (
            <tr key={s.id}>
              <th scope="row" className="sticky left-0 z-10 max-w-[190px] truncate bg-primary px-3 py-1.5 text-left font-medium"><Link to={on(`/teach/students/${s.id}`)} className="underline-offset-4 hover:underline">{s.name}</Link></th>
              <td className="tnum px-2 text-right text-calm">{s.average === null ? '' : `${s.average}%`}</td>
              {topics.map((t) => { const m = s.marks[t.id]; return <Cell key={t.id} value={m ? m[0] : null} faint={m ? m[1] < 3 : false} title={`${s.name}, ${sentence(t.name).toLowerCase()}: ${m ? `${m[0]}% over ${plural(m[1], 'answer')}` : 'not asked yet'}`} />; })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Cell = ({ value, title, faint }: { value: number | null; title: string; faint?: boolean }) => (
  <td title={title} className={cn('tnum h-8 w-10 min-w-[40px] rounded-[3px] text-center', value === null ? 'bg-white/[0.02]' : value >= 48 ? 'font-medium text-black' : 'text-white', faint && 'italic')} style={value === null ? undefined : { backgroundColor: `rgba(245,245,246,${shade(value)})` }}>
    {value === null ? <span className="sr-only">Not asked yet</span> : value}
  </td>
);
