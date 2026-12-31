/** What the class has been asked to do, and what they have been told. */
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { COMPANIES } from '../../../shared/companies';
import type { CourseKind } from '../../../shared/learning';
import type { AnnouncementLine, AssignmentDetail, AssignmentLine, BatchView, StudentList } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { KIND, Loading, PageTitle, Problem, Quiet, Section, Stale, Wrong, ago, day, due, kindOf, lower, pending, plural, sentence, today } from '../../components/parts';
import { Pill, SegmentedBar } from '../../components/visual';
import { Button, Input, Menu, Modal, Select, Textarea, useConfirm, useToast } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useInstitute } from '../../lib/institute';
import { sizeWords } from '../../../shared/cet/what';
import { PaperSelect } from './PaperSelect';
import { BatchSelect, TopicSelect, useBatches } from './shared';

export default function Work() {
  const { on } = useInstitute();
  const work = useApi<{ assignments: AssignmentLine[] }>(on('/teach/assignments'));
  const news = useApi<{ announcements: AnnouncementLine[] }>(on('/teach/announcements'));
  const batches = useBatches();
  const [open, setOpen] = useState<'give' | 'post' | string | null>(null);
  const [old, setOld] = useState(false);
  const go = useAction();
  const ask = useConfirm();
  const toast = useToast();
  const items = work.data?.assignments ?? [];
  const live = items.filter((a) => !a.closed);
  const past = items.filter((a) => a.closed);
  const change = (path: string, run: () => Promise<unknown>, said: string) => void go.run(async () => {
    await run();
    toast.success(said);
    await (path === 'work' ? work : news).reload();
  });
  const line = (a: AssignmentLine) => {
    const w = due(a.dueOn);
    const pct = a.people > 0 ? Math.round((a.done / a.people) * 100) : 0;
    return (
      <li key={a.id} className="flex items-center justify-between gap-4 px-4 transition-colors hover:bg-primary/50">
        <button type="button" onClick={() => setOpen(a.id)} className="min-w-0 flex-1 py-3.5 text-left">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[15px] font-medium text-white">{sentence(a.title)}</span>
            {w.late && !a.closed && pct < 100 && <Pill tone="amber">Overdue</Pill>}
            {pct === 100 && a.people > 0 && <Pill tone="emerald">Complete</Pill>}
          </div>
          <span className="mt-0.5 block text-[13px] text-calm">{a.batchName ?? plural(a.people, 'student')} · <span className={cn(w.late && !a.closed && 'text-warning')}>{a.closed ? `closed, was due ${day(a.dueOn)}` : lower(w.text)}</span></span>
        </button>
        <div className="hidden w-32 shrink-0 items-center gap-2 sm:flex">
          <SegmentedBar value={a.done} max={Math.max(1, a.people)} segments={6} tone={pct === 100 ? 'emerald' : w.late && !a.closed ? 'amber' : 'blue'} label={`${a.done} of ${a.people} done`} className="flex-1" />
          <span className="tnum w-11 text-right text-[13px] font-semibold text-white">{pct}%</span>
        </div>
        <span className="tnum shrink-0 text-[13.5px] font-medium text-white">{a.done}<span className="text-calm">/{a.people}</span></span>
        <Menu label={`More for ${a.title}`} items={[
          { label: 'Who has done it', onSelect: () => setOpen(a.id) },
          { label: a.closed ? 'Open it again' : 'Close it', onSelect: () => change('work', () => api.patch(on(`/teach/assignments/${a.id}`), { closed: !a.closed }), a.closed ? 'Open again.' : 'Closed. Students no longer see it.') },
          { label: 'Delete', danger: true, onSelect: () => void ask({ title: 'Delete this?', body: 'It disappears for the students too. What they have done stays in their record.', action: 'Delete', danger: true }).then((yes) => yes && change('work', () => api.delete(on(`/teach/assignments/${a.id}`)), 'Deleted.')) },
        ]} />
      </li>
    );
  };
  return (
    <Shell width="wide" title="Work">
      <PageTitle note="Students see these first when they open NERV." actions={<><Button variant="secondary" onClick={() => setOpen('post')}>Post an announcement</Button><Button onClick={() => setOpen('give')}>Give work</Button></>}>Work</PageTitle>
      <Wrong className="mt-3">{go.problem}</Wrong>
      <Section title={live.length ? `Assignments (${live.length})` : 'Assignments'} className="mt-8">
        <div className="rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
          {pending(work) ?? (live.length ? <ul className="divide-y divide-border">{live.map(line)}</ul> : <div className="p-5"><Quiet>Nothing open. Ask a batch for an interview, a written test, some practice answers or a lesson, with a day to finish by.</Quiet></div>)}
        </div>
        {past.length > 0 && (old ? <><h3 className="mb-2 mt-6 text-[14px] font-semibold text-calm">Closed</h3><div className="rounded-[16px] border border-border bg-surface shadow-[var(--lift)]"><ul className="divide-y divide-border">{past.map(line)}</ul></div></> : <Button size="sm" variant="ghost" className="-ml-3 mt-2" onClick={() => setOld(true)}>Show {past.length} closed</Button>)}
      </Section>
      <Section title="Announcements">
        <div className="rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
          {pending(news) ?? (news.data!.announcements.length ? (
            <ul className="divide-y divide-border">
              {news.data!.announcements.map((a) => (
                <li key={a.id} className={cn('flex items-start justify-between gap-4 px-4 py-4', a.ended && 'opacity-60')}>
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-medium text-white">{a.title}</h3>
                    {a.body && <p className="mt-1 max-w-[66ch] whitespace-pre-line text-[14px] leading-[1.55] text-calm">{a.body}</p>}
                    <p className="mt-1.5 text-[13px] text-calm-faint">{a.batchName ?? 'Everyone'} · {a.author} · {ago(a.at).toLowerCase()} · read by {a.reads}{a.endsOn && ` · ${a.ended ? 'ended' : 'until'} ${day(a.endsOn)}`}</p>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => void ask({ title: 'Remove this announcement?', action: 'Remove', danger: true }).then((yes) => yes && change('news', () => api.delete(on(`/teach/announcements/${a.id}`)), 'Removed.'))}>Remove</Button>
                </li>
              ))}
            </ul>
          ) : <div className="p-5"><Quiet>None. Use one for a change of time, a holiday, or what to bring.</Quiet></div>)}
        </div>
      </Section>
      <Stale problem={(work.data && work.problem) || (news.data && news.problem) || null} />
      {open === 'give' && <Give batches={batches.data?.batches ?? []} onClose={() => setOpen(null)} onDone={() => { setOpen(null); toast.success('Given. Students see it now.'); void work.reload(); }} />}
      {open === 'post' && <Post batches={batches.data?.batches ?? []} everyone={batches.data?.canEdit ?? false} onClose={() => setOpen(null)} onDone={() => { setOpen(null); toast.success('Posted.'); void news.reload(); }} />}
      {open && open !== 'give' && open !== 'post' && <Who id={open} onClose={() => setOpen(null)} />}
    </Shell>
  );
}

const TYPES = { interview: 'Do an interview', practice: 'Answer practice questions', lesson: 'Read a lesson', test: 'Take a written test' };

function Give({ batches, onClose, onDone }: { batches: BatchView[]; onClose: () => void; onDone: () => void }) {
  const { on } = useInstitute();
  const live = batches.filter((b) => !b.archived && !b.ended);
  const [form, setForm] = useState({ type: 'interview' as keyof typeof TYPES, kind: 'drill' as CourseKind, company: '', amount: '5', topicId: '', paper: 'imu-cet-half', dueOn: today(3), batchId: live.length === 1 ? live[0]!.id : '', note: '', title: '' });
  const [some, setSome] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const students = useApi<StudentList>(some ? on('/teach/students') : null);
  const go = useAction();
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const err = (field: string) => (go.field === field ? go.problem ?? undefined : undefined);
  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      await api.post(on('/teach/assignments'), {
        type: form.type, dueOn: form.dueOn, note: form.note, title: form.title, topicId: form.type === 'test' ? null : form.topicId || null,
        ...(form.type === 'interview' ? { kind: form.kind, ...(form.kind === 'panel' && form.company && !form.topicId ? { company: form.company } : {}) } : form.type === 'practice' ? { amount: Number(form.amount) } : form.type === 'test' ? { paper: form.paper } : {}),
        ...(some ? { memberIds: [...picked] } : { batchId: form.batchId || null }),
      });
      onDone();
    });
  };
  return (
    <Modal open onClose={onClose} title="Give work" size="md">
      <form onSubmit={save} className="space-y-4">
        <Select label="What" value={form.type} onChange={set('type')}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <div className="grid gap-4 sm:grid-cols-2">
          {form.type === 'interview' && <Select label="Which" value={form.topicId ? 'drill' : form.kind} disabled={Boolean(form.topicId)} onChange={set('kind')} hint={form.topicId ? 'A topic makes it a daily drill.' : undefined}>{Object.entries(KIND).filter(([k]) => k !== 'retake').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}
          {form.type === 'interview' && form.kind === 'panel' && !form.topicId && <Select label="Company" value={form.company} onChange={set('company')}><option value="">The next one for each student</option>{COMPANIES.map((c) => <option key={c.id} value={c.id}>{c.short}</option>)}</Select>}
          {form.type === 'practice' && <Input label="How many answers" type="number" min={1} max={50} value={form.amount} onChange={set('amount')} required error={err('amount')} />}
          {form.type === 'test' && <PaperSelect value={form.paper} onChange={set('paper')} error={err('paper')} />}
          {form.type !== 'test' && <TopicSelect label="Topic" none={form.type === 'lesson' ? 'Choose a topic' : 'Any topic'} value={form.topicId} onChange={set('topicId')} required={form.type === 'lesson'} error={err('topicId')} />}
          <Input label="Finish by" type="date" min={today()} value={form.dueOn} onChange={set('dueOn')} required error={err('dueOn')} />
          {!some && <BatchSelect label="For" none="Choose a batch" batches={live} value={form.batchId} onChange={set('batchId')} required error={err('batchId')} />}
        </div>
        {some && (students.data ? (
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-white/90">For ({picked.size} chosen)</legend>
            <ul className="max-h-48 overflow-y-auto rounded-lg border border-border bg-input-bg p-2">
              {students.data.students.filter((s) => ['active', 'invited', 'paused'].includes(s.status)).map((s) => (
                <li key={s.id}><label className="flex items-center gap-2.5 rounded px-2 py-1.5 text-[14px] hover:bg-white/5"><input type="checkbox" className="h-4 w-4 accent-accent" checked={picked.has(s.id)} onChange={() => setPicked((p) => { const n = new Set(p); if (!n.delete(s.id)) n.add(s.id); return n; })} />{s.name}<span className="ml-auto text-calm-faint">{s.average === null ? '' : `${s.average}%`}</span></label></li>
              ))}
            </ul>
          </fieldset>
        ) : <Loading />)}
        <button type="button" className="rounded text-[14px] text-white underline underline-offset-4" onClick={() => setSome((v) => !v)}>{some ? 'Give it to a whole batch instead' : 'Give it to some students only'}</button>
        <Textarea label="A note (optional)" value={form.note} onChange={set('note')} rows={2} maxLength={1000} className="!min-h-[60px]" placeholder="What to pay attention to" />
        {!['topicId', 'dueOn', 'batchId', 'amount', 'paper'].includes(go.field ?? '') && <Wrong>{go.problem}</Wrong>}
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={go.busy} disabled={some && !picked.size}>Give it</Button></div>
      </form>
    </Modal>
  );
}

function Post({ batches, everyone, onClose, onDone }: { batches: BatchView[]; everyone: boolean; onClose: () => void; onDone: () => void }) {
  const { on } = useInstitute();
  const [form, setForm] = useState({ title: '', body: '', batchId: '', endsOn: '' });
  const go = useAction();
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      await api.post(on('/teach/announcements'), { title: form.title, body: form.body, batchId: form.batchId || null, endsOn: form.endsOn || null });
      onDone();
    });
  };
  return (
    <Modal open onClose={onClose} title="Post an announcement">
      <form onSubmit={save} className="space-y-4">
        <Input label="Title" value={form.title} onChange={set('title')} required maxLength={160} />
        <Textarea label="Message" value={form.body} onChange={set('body')} rows={4} maxLength={4000} />
        <div className="grid gap-4 sm:grid-cols-2">
          <BatchSelect label="For" none={everyone ? 'Everyone' : 'Choose a batch'} batches={batches.filter((b) => !b.archived)} value={form.batchId} onChange={set('batchId')} required={!everyone} />
          <Input label="Show until" type="date" min={today()} value={form.endsOn} onChange={set('endsOn')} hint="Empty means two months" />
        </div>
        <Wrong>{go.problem}</Wrong>
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={go.busy}>Post it</Button></div>
      </form>
    </Modal>
  );
}

function Who({ id, onClose }: { id: string; onClose: () => void }) {
  const { on } = useInstitute();
  const { data: d, problem, reload } = useApi<AssignmentDetail>(on(`/teach/assignments/${id}`));
  const go = useAction();
  const [dueOn, setDueOn] = useState<string | null>(null);
  const a = d?.assignment;
  const left = d?.people.filter((p) => !p.doneAt) ?? [];
  const finished = d?.people.filter((p) => p.doneAt) ?? [];
  return (
    <Modal open onClose={onClose} title={a ? sentence(a.title) : 'Assignment'} description={a ? `${a.type === 'interview' ? kindOf(a.kind, a.company) : a.type === 'practice' ? plural(a.amount ?? 1, 'answer') : a.type === 'test' ? sizeWords(a.paper ?? '') : 'Lesson'}${a.topic ? ` on ${a.topic}` : ''}, due ${day(a.dueOn)}` : undefined}>
      {!d ? (problem ? <Problem message={problem} onRetry={() => void reload()} /> : <Loading />) : (
        <div className="space-y-5 text-[14px]">
          {a!.note && <p className="whitespace-pre-line text-calm">{a!.note}</p>}
          <div>
            <h3 className="font-semibold">Not done yet ({left.length})</h3>
            {left.length ? <ul className="mt-2 columns-2 gap-6 leading-[1.9] text-calm">{left.map((p) => <li key={p.id}><Link to={on(`/teach/students/${p.id}`)} className="hover:text-white hover:underline">{p.name}</Link></li>)}</ul> : <p className="mt-1 text-calm">Everyone has done it.</p>}
          </div>
          {finished.length > 0 && (
            <div>
              <h3 className="font-semibold">Done ({finished.length})</h3>
              <ul className="mt-2 divide-y divide-white/10">{finished.map((p) => <li key={p.id} className="flex justify-between gap-4 py-2"><Link to={on(p.interviewId ? `/teach/reports/${p.interviewId}` : p.attemptId ? `/teach/tests/${p.attemptId}` : `/teach/students/${p.id}`)} className="underline-offset-4 hover:underline">{p.name}</Link><span className="tnum text-calm">{p.percent !== null && <span className="text-white">{p.percent}%, </span>}{ago(p.doneAt).toLowerCase()}</span></li>)}</ul>
            </div>
          )}
          <form
            className="flex flex-wrap items-end gap-3 border-t border-white/10 pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              void go.run(async () => {
                await api.patch(on(`/teach/assignments/${id}`), { dueOn });
                setDueOn(null);
                await reload();
              });
            }}
          >
            <div className="w-44"><Input label="Finish by" type="date" value={dueOn ?? a!.dueOn} onChange={(e) => setDueOn(e.target.value)} /></div>
            <Button type="submit" variant="secondary" disabled={!dueOn || dueOn === a!.dueOn} loading={go.busy}>Change the day</Button>
            <Wrong>{go.problem}</Wrong>
          </form>
        </div>
      )}
    </Modal>
  );
}
