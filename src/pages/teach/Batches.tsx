/** All batches: active cohorts with course week progress, student count, and waiting requests. */
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight } from 'lucide-react';
import type { BatchView } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { PageTitle, Section, Stage, Stale, Wrong, day, pending, plural, today } from '../../components/parts';
import { Pill } from '../../components/visual';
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
          {live.length ? (
            <div className="settle settle-1 mt-6 grid gap-4 sm:grid-cols-2">
              {live.map((b) => <BatchCard key={b.id} b={b} to={on(`/teach/batches/${b.id}`)} />)}
            </div>
          ) : (
            <Stage className="mt-6">
              <h2 className="font-montserrat text-[22px] font-bold tracking-[-0.02em]">No batches yet</h2>
              <p className="mt-2 max-w-[56ch] text-[15px] leading-[1.55] text-calm">{d!.canEdit ? 'Make one for each class you teach. You can change its dates later.' : 'Ask the owner of your institute to give you a batch.'}</p>
              {d!.canEdit && <Button size="lg" className="mt-6" onClick={() => setAdding(true)}>Make a batch</Button>}
            </Stage>
          )}
          {old.length > 0 && (
            <Section title="Archived">
              <div className="grid gap-4 sm:grid-cols-2">
                {old.map((b) => <BatchCard key={b.id} b={b} to={on(`/teach/batches/${b.id}`)} />)}
              </div>
            </Section>
          )}
        </>
      )}
      <Stale problem={d ? list.problem : null} />
      {adding && <BatchForm onClose={() => setAdding(false)} onSaved={(b) => { void list.reload(); navigate(on(`/teach/batches/${b.id}`)); }} />}
    </Shell>
  );
}

const BatchCard = ({ b, to }: { b: BatchView; to: string }) => {
  const pct = b.week ? Math.min(100, Math.round((b.week / 13) * 100)) : b.ended ? 100 : 0;
  return (
    <Link to={to} className="group flex flex-col justify-between rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)] transition-colors hover:border-border-strong">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-[16.5px] font-semibold text-white group-hover:underline">{b.name}</h2>
            <p className="mt-0.5 text-[13px] text-calm">{b.courseName ?? 'Mixed courses'} · {day(b.startsOn)} – {day(b.endsOn)}</p>
          </div>
          <ArrowRight size={16} className="mt-1 shrink-0 text-calm transition-transform group-hover:translate-x-0.5 group-hover:text-white" aria-hidden />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          <Pill tone={b.ended || b.archived ? 'slate' : b.week ? 'blue' : 'violet'}>
            {b.archived ? 'Archived' : b.ended ? `Ended ${day(b.endsOn)}` : b.week ? `Week ${b.week} of 13` : `Starts ${day(b.startsOn)}`}
          </Pill>
          <Pill tone="slate">{plural(b.students, 'student')}</Pill>
          {b.waiting > 0 && <Pill tone="amber">{b.waiting} waiting</Pill>}
          {b.joinCode && <Pill tone="emerald">Class link open</Pill>}
        </div>
      </div>

      {!b.archived && (
        <div className="mt-4">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
    </Link>
  );
};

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
