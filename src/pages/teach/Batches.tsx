import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type { BatchView } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { PageTitle, Rows, Section, Stage, Stale, Wrong, day, pending, plural, today } from '../../components/parts';
import { Button, Input, Modal } from '../../components/ui';
import { useInstitute } from '../../lib/institute';
import { CourseSelect, useBatches } from './shared';

export default function Batches() {
  const { on } = useInstitute();
  const list = useBatches();
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();
  const d = list.data;
  const live = d?.batches.filter((b) => !b.archived) ?? [];
  const old = d?.batches.filter((b) => b.archived) ?? [];
  return (
    <Shell width="wide" title="Batches">
      <PageTitle note="A batch sets the course and the start date. Week one begins on that day." actions={d?.canEdit && live.length > 0 && <Button onClick={() => setAdding(true)}>Make a batch</Button>}>Batches</PageTitle>
      {pending(list) ?? (
        <>
          {live.length ? <Rows className="settle settle-1 mt-6">{live.map((b) => <Line key={b.id} b={b} to={on(`/teach/batches/${b.id}`)} />)}</Rows> : (
            <Stage className="mt-6">
              <h2 className="font-montserrat text-[22px] font-bold tracking-[-0.02em]">No batches yet</h2>
              <p className="mt-2 max-w-[56ch] text-[15px] leading-[1.55] text-calm">{d!.canEdit ? 'Make one for each class you teach. You can change its dates later.' : 'Ask the owner of your institute to give you a batch.'}</p>
              {d!.canEdit && <Button size="lg" className="mt-6" onClick={() => setAdding(true)}>Make a batch</Button>}
            </Stage>
          )}
          {old.length > 0 && <Section title="Archived"><Rows>{old.map((b) => <Line key={b.id} b={b} to={on(`/teach/batches/${b.id}`)} />)}</Rows></Section>}
        </>
      )}
      <Stale problem={d ? list.problem : null} />
      {adding && <BatchForm onClose={() => setAdding(false)} onSaved={(b) => { void list.reload(); navigate(on(`/teach/batches/${b.id}`)); }} />}
    </Shell>
  );
}

const Line = ({ b, to }: { b: BatchView; to: string }) => (
  <li>
    <Link to={to} className="flex items-center justify-between gap-4 py-4 hover:bg-white/[0.03]">
      <span className="min-w-0">
        <span className="block text-[16px] font-medium">{b.name}</span>
        <span className="block text-[14px] text-calm">{b.ended ? `Ended ${day(b.endsOn)}` : b.week ? `Week ${b.week} of 13` : `Starts ${day(b.startsOn)}`}{b.courseName && `, ${b.courseName}`}</span>
      </span>
      <span className="shrink-0 text-right text-[14px] text-calm">{plural(b.students, 'student')}{b.waiting > 0 && <span className="block text-white">{b.waiting} waiting</span>}</span>
    </Link>
  </li>
);

export function BatchForm({ batch, onClose, onSaved }: { batch?: BatchView; onClose: () => void; onSaved: (b: BatchView) => void }) {
  const { on } = useInstitute();
  const go = useAction();
  const [form, setForm] = useState({ name: batch?.name ?? '', course: batch?.course ?? '', startsOn: batch?.startsOn ?? today(), endsOn: batch?.endsOn ?? '' });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const err = (field: string) => (go.field === field ? go.problem ?? undefined : undefined);
  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      const body = { name: form.name, course: form.course || null, startsOn: form.startsOn, ...(form.endsOn ? { endsOn: form.endsOn } : {}) };
      const r = batch ? await api.patch<{ batch: BatchView }>(on(`/teach/batches/${batch.id}`), body) : await api.post<{ batch: BatchView }>(on('/teach/batches'), body);
      onSaved(r.batch);
    });
  };
  return (
    <Modal open onClose={onClose} title={batch ? 'Edit the batch' : 'Make a batch'}>
      <form onSubmit={save} className="space-y-4">
        <Input label="Name" value={form.name} onChange={set('name')} required maxLength={120} placeholder="January evening batch" error={err('name')} />
        <CourseSelect label="Course" none="Mixed, or not decided" value={form.course} onChange={set('course')} hint="Decides which topics they are asked about. A student can have a course of their own." error={err('course')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="First day" type="date" value={form.startsOn} onChange={set('startsOn')} required error={err('startsOn')} />
          <Input label="Last day" type="date" value={form.endsOn} min={form.startsOn} onChange={set('endsOn')} hint={batch ? undefined : 'Empty means 13 weeks'} error={err('endsOn')} />
        </div>
        {!['name', 'course', 'startsOn', 'endsOn'].includes(go.field ?? '') && <Wrong>{go.problem}</Wrong>}
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={go.busy}>{batch ? 'Save' : 'Make it'}</Button></div>
      </form>
    </Modal>
  );
}
