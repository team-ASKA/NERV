/** Everyone, with filters, and the same change for many at once. */
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Download, Search, Upload, UserPlus } from 'lucide-react';
import type { BulkResult, StudentLine, StudentList } from '../../../shared/views';
import { api, download, words } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { LinksOnce, type Links } from '../../components/LinksOnce';
import { Shell } from '../../components/Shell';
import { PageTitle, Quiet, READY, STATUS, Stage, Stale, Wrong, ago, mobile, pending, plural, sentence, tableHead } from '../../components/parts';
import { Button, Input, Menu, Modal, Select, useConfirm, useToast } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useInstitute } from '../../lib/institute';
import { AddStudent, ImportStudents } from './AddStudents';
import { BatchSelect, useBatches, useInstituteName } from './shared';

const DAY = 86_400_000;
const VIEWS = {
  '': 'Everyone here', ready: 'Ready', stuck: 'Stuck', active: 'Active', invited: 'Not joined yet', requested: 'Waiting for approval', attention: 'Need something', quiet: 'Quiet for 5 days', unsafe: 'Unsafe answer open', paused: 'Paused', left: 'Left',
} as const;
type View = keyof typeof VIEWS;

const SORTS = { name: 'Name', recent: 'Last active', average: 'Average, lowest first', interviews: 'Interviews, fewest first' } as const;
type Sort = keyof typeof SORTS;

function fits(s: StudentLine, v: View): boolean {
  const last = s.lastActiveAt ? Date.now() - Date.parse(s.lastActiveAt) : Infinity;
  switch (v) {
    case '': return s.status !== 'left';
    case 'ready': case 'stuck': return s.status === 'active' && s.ready?.state === v;
    case 'attention': return s.status === 'requested' || (s.status === 'active' && (s.deviceWaiting || s.consent === 'guardian_pending' || s.safetyFlags > 0));
    case 'quiet': return s.status === 'active' && last >= 5 * DAY;
    case 'unsafe': return s.status === 'active' && s.safetyFlags > 0;
    default: return s.status === v;
  }
}
const order: Record<Sort, (a: StudentLine, b: StudentLine) => number> = {
  name: (a, b) => a.name.localeCompare(b.name),
  recent: (a, b) => Date.parse(b.lastActiveAt ?? '2000-01-01') - Date.parse(a.lastActiveAt ?? '2000-01-01'),
  average: (a, b) => (a.average ?? 101) - (b.average ?? 101),
  interviews: (a, b) => a.sessions - b.sessions,
};

/** The one thing to know about this student, if there is one. */
function noteOn(s: StudentLine): string | null {
  if (s.status === 'requested') return s.request?.listed ? 'Asked to join, and is on your list' : 'Asked to join';
  if (s.status === 'invited') return s.linkUntil ? 'Has a link, not joined yet' : 'Not joined, and the link has run out';
  if (s.erased) return null;
  if (s.status !== 'active') return STATUS[s.status];
  if (s.deviceWaiting) return 'New device waiting';
  if (s.consent === 'guardian_pending') return 'Guardian’s form to confirm';
  if (s.safetyFlags) return 'Unsafe answer open';
  return null;
}

export default function Students() {
  const { on } = useInstitute();
  const list = useApi<StudentList>(on('/teach/students'));
  const batches = useBatches();
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<'add' | 'import' | 'move' | null>(null);
  const [made, setMade] = useState<Links | null>(null);
  const [moveTo, setMoveTo] = useState('');
  const go = useAction();
  const ask = useConfirm();
  const toast = useToast();
  const view = (params.get('show') ?? '') as View;
  const batch = params.get('batch') ?? '';
  const sort = (params.get('sort') ?? 'name') as Sort;
  const put = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setPicked(new Set());
    setParams(next, { replace: true });
  };

  const all = list.data?.students;
  const shown = useMemo(() => {
    const q = text.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    return (all ?? [])
      .filter((s) => fits(s, view) && (!batch || (batch === 'none' ? !s.batchId : s.batchId === batch)))
      .filter((s) => !q || [s.name, s.request?.name, s.rollNo, s.email].some((v) => v?.toLowerCase().includes(q)) || (digits.length > 3 && s.phone?.includes(digits)))
      .sort(order[sort] ?? order.name);
  }, [all, text, view, batch, sort]);
  const nameOf = (id: string | null) => batches.data?.batches.find((b) => b.id === id)?.name ?? null;
  // Nothing can be done for someone who deleted their account.
  const choosable = shown.filter((s) => !s.erased);
  const chosen = choosable.filter((s) => picked.has(s.id));
  const can = (status: StudentLine['status'][]) => chosen.length > 0 && chosen.every((s) => status.includes(s.status));
  const institute = useInstituteName();

  const bulk = (action: string, extra: object = {}) =>
    go.run(async () => {
      const r = await api.post<BulkResult>(on('/teach/students/bulk'), { ids: chosen.map((s) => s.id), action, ...extra });
      await list.reload();
      const links = r.done.filter((d) => d.joinCode || d.resetToken);
      if (links.length) setMade({ people: links, institute });
      if (r.failed.length) toast.warning(`${r.done.length} done. ${plural(r.failed.length, 'student was', 'students were')} left as they are: ${r.failed[0]!.reason}`);
      else if (!links.length) toast.success(`Done for ${plural(r.done.length, 'student')}.`);
      setPicked(new Set());
      setOpen(null);
    });
  const sure = async (title: string, body: string, action: string, run: () => Promise<unknown>, danger = false) => {
    if (await ask({ title, body, action, danger })) await run();
  };
  const n = plural(chosen.length, 'student');
  const toggle = (id: string) => setPicked((p) => {
    const next = new Set(p);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <Shell width="wide" title="Students">
      <PageTitle
        note={list.data && `${list.data.seats.used} of ${list.data.seats.limit} places taken.`}
        actions={
          <>
            <Button variant="secondary" leftIcon={<Upload size={15} aria-hidden />} onClick={() => setOpen('import')}>Bring in a list</Button>
            <Button leftIcon={<UserPlus size={15} aria-hidden />} onClick={() => setOpen('add')}>Add a student</Button>
          </>
        }
      >
        Students
      </PageTitle>
      {pending(list) ?? (all!.length === 0 ? (
        <Stage className="mt-6">
          <h2 className="font-montserrat text-[22px] font-bold tracking-[-0.02em]">No students yet</h2>
          <p className="mt-2 max-w-[56ch] text-[15px] leading-[1.55] text-calm">Paste the class list from Excel or Google Sheets, and NERV works out which column is which. Each student then gets a link of their own.</p>
          <div className="mt-6 flex flex-wrap gap-3"><Button size="lg" onClick={() => setOpen('import')}>Bring in a list</Button><Button size="lg" variant="ghost" onClick={() => setOpen('add')}>Add one by hand</Button></div>
        </Stage>
      ) : (
        <>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <div className="min-w-[200px] flex-1 basis-56"><Input aria-label="Search by name, number, email or roll number" placeholder="Search name, number or roll" leftIcon={<Search size={16} aria-hidden />} value={text} onChange={(e) => setText(e.target.value)} className="!py-2" /></div>
            <Select aria-label="Show" value={view} onChange={(e) => put('show', e.target.value)}>{Object.entries(VIEWS).map(([k, v]) => <option key={k} value={k}>{v} ({all!.filter((s) => fits(s, k as View)).length})</option>)}</Select>
            {(batches.data?.batches.length ?? 0) > 0 && <BatchSelect aria-label="Batch" none="All batches" batches={batches.data!.batches} value={batch} onChange={(e) => put('batch', e.target.value)} />}
            <Select aria-label="Order" value={sort} onChange={(e) => put('sort', e.target.value === 'name' ? '' : e.target.value)}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
            <Button variant="ghost" size="icon" aria-label="Download the list for Excel" title="Download the list for Excel" onClick={() => download(on('/teach/students/export'), 'students.csv').catch((e) => toast.error(words(e)))}><Download size={17} /></Button>
          </div>

          <div className={cn('-mx-2 mt-3 flex min-h-[48px] flex-wrap items-center gap-2 rounded-lg px-2 py-1.5', chosen.length > 0 && 'sticky top-16 z-30 border border-border-strong bg-surface-overlay')}>
            {chosen.length > 0 ? (
              <>
                <span className="mr-2 text-[14px] font-medium">{chosen.length} chosen</span>
                {can(['requested']) && <Button size="sm" loading={go.busy} onClick={() => void bulk('approve')}>Let them in</Button>}
                {can(['invited']) && <Button size="sm" loading={go.busy} onClick={() => void sure(`New links for ${n}?`, 'Links you sent them before stop working.', 'Make the links', () => bulk('invite'))}>Make join links</Button>}
                {can(['active', 'invited', 'paused', 'requested']) && <Button size="sm" variant="secondary" onClick={() => setOpen('move')}>Move to a batch</Button>}
                {can(['active']) && <Button size="sm" variant="secondary" onClick={() => void sure(`Pause ${n}?`, 'They are signed out and cannot practise until you resume them. Nothing is deleted.', 'Pause', () => bulk('pause'))}>Pause</Button>}
                {can(['paused']) && <Button size="sm" variant="secondary" loading={go.busy} onClick={() => void bulk('resume')}>Resume</Button>}
                {can(['left']) && <Button size="sm" loading={go.busy} onClick={() => void bulk('restore')}>Bring back</Button>}
                <Menu label="More for the chosen students" items={[
                  can(['active', 'paused']) && { label: 'Make password links', onSelect: () => void sure(`Password links for ${n}?`, 'Their present passwords go on working until they use the link.', 'Make the links', () => bulk('reset-password')) },
                  chosen.every((s) => s.consent === 'guardian_pending') && { label: 'Confirm guardians’ forms', onSelect: () => void sure(`Confirm the forms of ${n}?`, 'Only do this when you have the signed form of each one.', 'I have them', () => bulk('confirm-guardian')) },
                  can(['active', 'paused']) && { label: 'Sign out everywhere', onSelect: () => void bulk('sign-out') },
                  can(['requested']) && { label: 'Turn down', danger: true, onSelect: () => void sure(`Turn down ${n}?`, 'Their request is removed, and so is the account they made for it.', 'Turn down', () => bulk('reject'), true) },
                  can(['active', 'invited', 'paused']) && { label: 'Mark as left', danger: true, onSelect: () => void sure(`Mark ${n} as left?`, 'They lose access and free their places. You can bring them back later.', 'Mark as left', () => bulk('leave'), true) },
                ]} />
                <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setPicked(new Set())}>Clear</Button>
              </>
            ) : <span className="text-[13px] text-calm">{plural(shown.length, 'student')}</span>}
          </div>
          <Wrong>{go.problem}</Wrong>

          {shown.length ? (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[340px] text-[14px]">
                <thead>
                  <tr className={tableHead}>
                    <th className="w-9 py-2.5"><input type="checkbox" aria-label="Choose everyone shown" className="h-4 w-4 accent-accent align-middle" disabled={!choosable.length} checked={chosen.length > 0 && chosen.length === choosable.length} ref={(el) => { if (el) el.indeterminate = chosen.length > 0 && chosen.length < choosable.length; }} onChange={() => setPicked(chosen.length === choosable.length ? new Set() : new Set(choosable.map((s) => s.id)))} /></th>
                    <th className="py-2.5 pr-4 font-normal">Student</th>
                    <th className="hidden py-2.5 pr-4 font-normal md:table-cell">Batch</th>
                    <th className="hidden py-2.5 pr-4 text-right font-normal sm:table-cell">Interviews</th>
                    <th className="py-2.5 pr-4 text-right font-normal">Average</th>
                    <th className="hidden py-2.5 pr-4 text-right font-normal lg:table-cell">Written test</th>
                    <th className="hidden py-2.5 pr-4 font-normal md:table-cell">Ready?</th>
                    <th className="hidden py-2.5 pr-4 font-normal lg:table-cell">Needs work on</th>
                    <th className="hidden py-2.5 text-right font-normal sm:table-cell">Last active</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((s) => {
                    const note = noteOn(s);
                    return (
                      <tr key={s.id} className={cn('border-b border-white/[0.07] align-top hover:bg-white/[0.03]', picked.has(s.id) && 'bg-white/[0.05]')}>
                        <td className="py-3">{!s.erased && <input type="checkbox" aria-label={`Choose ${s.name || s.request?.name}`} className="mt-0.5 h-4 w-4 accent-accent" checked={picked.has(s.id)} onChange={() => toggle(s.id)} />}</td>
                        <td className="py-3 pr-4">
                          <Link to={on(`/teach/students/${s.id}`)} className="text-[15px] font-medium text-white underline-offset-4 hover:underline">{s.name || s.request?.name || 'No name'}</Link>
                          <span className="block text-[13px] text-calm">{s.rollNo || mobile(s.phone) || s.email}</span>
                          {note && <span className={cn('block text-[13px]', s.safetyFlags && s.status === 'active' ? 'text-warning' : 'text-white/90')}>{note}</span>}
                        </td>
                        <td className="hidden py-3 pr-4 text-calm md:table-cell">{nameOf(s.batchId) ?? 'None'}</td>
                        <td className="tnum hidden py-3 pr-4 text-right sm:table-cell">{s.sessions}</td>
                        <td className="tnum py-3 pr-4 text-right font-medium">{s.average === null ? <span className="font-normal text-calm-faint">None</span> : `${s.average}%`}</td>
                        <td className="tnum hidden py-3 pr-4 text-right lg:table-cell">{s.written.last === null ? <span className="text-calm-faint">None</span> : `${s.written.last}%`}</td>
                        <td className="hidden whitespace-nowrap py-3 pr-4 md:table-cell">{s.ready && s.ready.state !== 'early' ? <span className={READY[s.ready.state].className}>{READY[s.ready.state].label}</span> : <span className="text-calm-faint">{s.ready ? 'Too early' : ''}</span>}</td>
                        <td className="hidden max-w-[220px] py-3 pr-4 text-calm lg:table-cell">{s.weakTopics.slice(0, 2).map(sentence).join(', ')}{s.weakTopics.length > 2 && ` and ${s.weakTopics.length - 2} more`}</td>
                        <td className="hidden whitespace-nowrap py-3 text-right text-calm sm:table-cell">{s.status === 'invited' || s.status === 'requested' ? '' : ago(s.lastActiveAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <Quiet className="mt-4">Nobody matches. Change the search or what is shown.</Quiet>}
          <Stale problem={list.problem} />
        </>
      ))}

      {open === 'add' && <AddStudent batches={batches.data?.batches ?? []} batch={batch} onClose={() => setOpen(null)} onAdded={(p) => { setOpen(null); setMade({ people: p, institute }); void list.reload(); }} />}
      {open === 'import' && <ImportStudents batches={batches.data?.batches ?? []} batch={batch} onClose={() => setOpen(null)} onAdded={(p) => { setOpen(null); setMade({ people: p, institute }); void list.reload(); }} />}
      <Modal open={open === 'move'} onClose={() => setOpen(null)} title={`Move ${n}`} size="sm" footer={<><Button variant="ghost" onClick={() => setOpen(null)}>Cancel</Button><Button loading={go.busy} onClick={() => void bulk('set-batch', { batchId: moveTo || null })}>Move</Button></>}>
        <BatchSelect label="Batch" none={batches.data?.canEdit ? 'No batch' : undefined} batches={batches.data?.batches} value={moveTo} onChange={(e) => setMoveTo(e.target.value)} />
        <p className="mt-3 text-[14px] leading-[1.5] text-calm">Their course week follows the new batch’s start date. What they have done stays.</p>
        <Wrong className="mt-2">{go.problem}</Wrong>
      </Modal>
      <LinksOnce made={made} onClose={() => setMade(null)} />
    </Shell>
  );
}
