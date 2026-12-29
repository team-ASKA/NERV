/** Every institute, what it may use, and a way in to look. */
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type { AdminOverview, InstituteLine, NewPerson } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { LinksOnce, type Links } from '../../components/LinksOnce';
import { Shell } from '../../components/Shell';
import { Figures, PageTitle, Quiet, Rows, Stale, Wrong, mobile, pending, plural, textLink } from '../../components/parts';
import { Badge, Button, Input, Menu, Modal, useConfirm, useToast } from '../../components/ui';
import { cn } from '../../lib/cn';

export default function Institutes() {
  const answer = useApi<AdminOverview>('/admin/overview');
  const d = answer.data;
  const [open, setOpen] = useState<'add' | InstituteLine | null>(null);
  const [made, setMade] = useState<Links | null>(null);
  const go = useAction();
  const ask = useConfirm();
  const toast = useToast();
  const navigate = useNavigate();
  const setStatus = (i: InstituteLine, status: 'active' | 'suspended') => go.run(async () => {
    await api.patch(`/admin/institutes/${i.id}`, { status });
    await answer.reload();
    toast.success(status === 'suspended' ? `${i.name} is suspended.` : `${i.name} is open again.`);
  });
  return (
    <Shell width="wide" title="Institutes">
      <PageTitle actions={<Button onClick={() => setOpen('add')}>Add an institute</Button>}>Institutes</PageTitle>
      <Wrong className="mt-3">{go.problem}</Wrong>
      {pending(answer) ?? (
        <>
          {d!.attention.length > 0 && (
            <div className="mt-5 border-l-2 border-warning pl-4 text-[14px]">
              <p className="font-medium text-warning">{d!.attention.length === 1 ? 'Something needs you' : `${d!.attention.length} things need you`}</p>
              <ul className="mt-1 space-y-1 text-calm">{d!.attention.map((t) => <li key={t} className="max-w-[80ch] break-words">{t}</li>)}</ul>
              <Link to="/admin/health" className={cn('mt-1.5 inline-block', textLink)}>Open Health</Link>
            </div>
          )}
          {d!.questions.approved === 0 && <p className="mt-4 text-[14px] text-warning">No question is approved yet. On a live site, students cannot start an interview until some are. <Link to="/admin/questions" className={textLink}>Check questions</Link></p>}
          <Figures className="settle settle-1 mt-6" items={[
            { label: 'Interviews today', value: d!.interviewsToday.toLocaleString('en-IN') },
            { label: 'Students', value: d!.institutes.reduce((n, i) => n + i.students, 0).toLocaleString('en-IN'), note: `${d!.institutes.reduce((n, i) => n + i.activeThisWeek, 0)} practised this week` },
            { label: 'Reports being marked', value: d!.reports.waiting, note: d!.reports.failed ? <Link to="/admin/health" className="text-warning underline underline-offset-4">{d!.reports.failed} failed</Link> : 'None failed' },
            { label: 'Questions to check', value: d!.questions.draft, note: <Link to="/admin/questions" className="underline underline-offset-4 hover:text-white">{d!.questions.approved} approved</Link> },
          ]} />
          {d!.institutes.length === 0 ? (
            <Quiet className="mt-8">None yet. Add the first one, and send its owner the link you get. They bring in their own students.</Quiet>
          ) : (
            <Rows className="settle settle-2 mt-8">
              {d!.institutes.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-4 py-4">
                  <div className={cn('min-w-0', i.status === 'suspended' && 'opacity-60')}>
                    <Link to={`/teach?institute=${i.id}`} className="text-[16px] font-medium text-white underline-offset-4 hover:underline">{i.name}</Link>
                    <p className="text-[14px] text-calm">{i.students} of {plural(i.seatLimit, 'place')} taken, {i.activeThisWeek} practised this week, {plural(i.today, 'interview')} today</p>
                    <p className="text-[13px] text-calm-faint">{[i.owner && `Owner ${i.owner}`, i.contactName && i.contactName !== i.owner && `talk to ${i.contactName}`, mobile(i.contactPhone), i.contactEmail].filter(Boolean).join(', ') || 'No owner has joined yet'}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {i.status === 'suspended' && <Badge variant="warning">Suspended</Badge>}
                    <Menu label={`More for ${i.name}`} items={[
                      { label: 'Look in as staff', onSelect: () => navigate(`/teach?institute=${i.id}`) },
                      { label: 'Name and limits', onSelect: () => setOpen(i) },
                      { label: 'Its log', onSelect: () => navigate(`/admin/log?institute=${i.id}`) },
                      i.status === 'suspended'
                        ? { label: 'Open again', onSelect: () => void setStatus(i, 'active') }
                        : { label: 'Suspend', danger: true, onSelect: () => void ask({ title: `Suspend ${i.name}?`, body: 'Its staff and students can still sign in and read reports, but nobody can practise until you open it again. Nothing is deleted.', action: 'Suspend', danger: true }).then((yes) => yes && setStatus(i, 'suspended')) },
                    ]} />
                  </div>
                </li>
              ))}
            </Rows>
          )}
        </>
      )}
      <Stale problem={d ? answer.problem : null} />
      {open && (
        <InstituteForm
          institute={open === 'add' ? null : open}
          onClose={() => setOpen(null)}
          onSaved={(links) => {
            setOpen(null);
            if (links) setMade(links);
            else toast.success('Saved.');
            void answer.reload();
          }}
        />
      )}
      <LinksOnce made={made} onClose={() => setMade(null)} />
    </Shell>
  );
}

function InstituteForm({ institute: i, onClose, onSaved }: { institute: InstituteLine | null; onClose: () => void; onSaved: (made: Links | null) => void }) {
  const go = useAction();
  const [form, setForm] = useState({
    name: i?.name ?? '', seatLimit: String(i?.seatLimit ?? 40), maxDevices: String(i?.maxDevices ?? 1), dailySessions: String(i?.dailySessions ?? 2), totalSessions: String(i?.totalSessions ?? 100), ownerName: '', ownerEmail: '', ownerPhone: '',
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const err = (field: string) => (go.field === field ? go.problem ?? undefined : undefined);
  const number = (key: 'seatLimit' | 'maxDevices' | 'dailySessions' | 'totalSessions', label: string, max: number) => (
    <Input label={label} type="number" inputMode="numeric" min={1} max={max} value={form[key]} onChange={set(key)} required error={err(key)} />
  );
  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      const limits = { name: form.name, seatLimit: Number(form.seatLimit), maxDevices: Number(form.maxDevices), dailySessions: Number(form.dailySessions), totalSessions: Number(form.totalSessions) };
      if (i) {
        await api.patch(`/admin/institutes/${i.id}`, limits);
        onSaved(null);
      } else {
        const { owner } = await api.post<{ id: string; owner: NewPerson }>('/admin/institutes', { ...limits, ownerName: form.ownerName, ownerEmail: form.ownerEmail, ownerPhone: form.ownerPhone });
        onSaved({ institute: form.name, people: [owner] });
      }
    });
  };
  return (
    <Modal open onClose={onClose} title={i ? i.name : 'Add an institute'} description={i ? undefined : 'The owner gets a link, chooses a password, and brings in the students.'}>
      <form onSubmit={save} className="space-y-4">
        <Input label="Name of the institute" value={form.name} onChange={set('name')} required minLength={2} maxLength={160} error={err('name')} />
        <div className="grid gap-4 sm:grid-cols-2">
          {number('seatLimit', 'Places for students', 5000)}
          {number('maxDevices', 'Devices for each student', 3)}
          {number('dailySessions', 'Interviews a day', 10)}
          {number('totalSessions', 'Interviews in the course', 1000)}
        </div>
        {!i && (
          <fieldset className="space-y-4 border-t border-white/10 pt-4">
            <legend className="sr-only">The owner</legend>
            <Input label="Owner’s name" value={form.ownerName} onChange={set('ownerName')} required maxLength={120} error={err('ownerName')} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Owner’s mobile number" type="tel" value={form.ownerPhone} onChange={set('ownerPhone')} maxLength={30} error={err('ownerPhone')} />
              <Input label="Owner’s email" type="email" value={form.ownerEmail} onChange={set('ownerEmail')} maxLength={254} error={err('ownerEmail')} />
            </div>
          </fieldset>
        )}
        {!['name', 'seatLimit', 'maxDevices', 'dailySessions', 'totalSessions', 'ownerName', 'ownerPhone', 'ownerEmail'].includes(go.field ?? '') && <Wrong>{go.problem}</Wrong>}
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={go.busy}>{i ? 'Save' : 'Add and make a link'}</Button></div>
      </form>
    </Modal>
  );
}
