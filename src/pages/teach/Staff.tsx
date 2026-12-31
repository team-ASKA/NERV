/** Owners and teachers. Only an owner opens this page. */
import { useState, type FormEvent } from 'react';
import type { ActionResult, BatchView, NewPerson, StaffLine } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { LinksOnce, type Links } from '../../components/LinksOnce';
import { Shell } from '../../components/Shell';
import { PageTitle, STATUS, Stale, Wrong, ago, mobile, pending } from '../../components/parts';
import { Pill } from '../../components/visual';
import { Badge, Button, Input, Menu, Modal, Select, useConfirm, useToast } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useInstitute } from '../../lib/institute';
import { useBatches, useInstituteName } from './shared';

export default function Staff() {
  const { on } = useInstitute();
  const list = useApi<{ staff: StaffLine[] }>(on('/teach/staff'));
  const batches = useBatches();
  const institute = useInstituteName();
  const [open, setOpen] = useState<'add' | StaffLine | null>(null);
  const [made, setMade] = useState<Links | null>(null);
  const go = useAction();
  const ask = useConfirm();
  const toast = useToast();
  const names = (ids: string[] | null) => (ids === null ? 'Every batch' : ids.length ? ids.map((id) => batches.data?.batches.find((b) => b.id === id)?.name).filter(Boolean).join(', ') : 'No batch yet');
  const act = (p: StaffLine, action: string, said?: string) => go.run(async () => {
    const r = await api.post<ActionResult>(on(`/teach/staff/${p.id}/${action}`));
    if (r.joinCode || r.resetToken) setMade({ people: [{ ...p, joinCode: r.joinCode, resetToken: r.resetToken }], institute, hours: r.hours });
    else if (said) toast.success(said);
    await list.reload();
  });
  return (
    <Shell width="wide" title="Staff">
      <PageTitle note="Teachers see only the batches you give them. Owners see and change everything." actions={<Button onClick={() => setOpen('add')}>Add someone</Button>}>Staff</PageTitle>
      <Wrong className="mt-3">{go.problem}</Wrong>
      {pending(list) ?? (
        <div className="settle settle-1 mt-6 rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
          <ul className="divide-y divide-border">
            {list.data!.staff.map((p) => (
              <li key={p.id} className={cn('flex items-center justify-between gap-4 px-4 py-4', p.status === 'left' && 'opacity-60')}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[15px] font-semibold text-white">{p.name}{p.you && <span className="font-normal text-calm"> (you)</span>}</p>
                    <Pill tone={p.role === 'owner' ? 'violet' : 'blue'}>{p.role === 'owner' ? 'Owner' : 'Teacher'}</Pill>
                  </div>
                  <p className="mt-0.5 text-[13.5px] text-calm">{p.role === 'owner' ? 'Every batch' : names(p.batchIds)}</p>
                  <p className="mt-0.5 text-[12.5px] text-calm-faint">{[p.email, mobile(p.phone), p.erased ? 'nothing else is kept' : p.status === 'invited' ? (p.linkUntil ? 'has a link, not joined yet' : 'link has run out') : `last here ${ago(p.lastSignInAt).toLowerCase()}`, p.secondFactor && 'uses an authenticator app'].filter(Boolean).join(' · ')}</p>
                </div>
                <div className="flex items-center gap-2">
                  {p.status !== 'active' && <Badge variant="outline">{STATUS[p.status]}</Badge>}
                  <Menu label={`More for ${p.name}`} items={[
                    p.status !== 'left' && { label: 'Edit', onSelect: () => setOpen(p) },
                    p.status === 'invited' && { label: 'Make a new join link', onSelect: () => void act(p, 'invite') },
                    p.status === 'active' && { label: 'Make a password link', onSelect: () => void act(p, 'reset-password') },
                    p.status === 'active' && { label: 'Sign out everywhere', onSelect: () => void act(p, 'sign-out', 'Signed out everywhere.') },
                    p.status === 'active' && !p.you && { label: 'Pause', onSelect: () => void act(p, 'pause', `${p.name} is paused.`) },
                    p.status === 'paused' && { label: 'Resume', onSelect: () => void act(p, 'resume') },
                    p.status === 'left' && !p.erased && { label: 'Bring back', onSelect: () => void act(p, 'restore') },
                    !p.you && p.status !== 'left' && { label: 'Remove', danger: true, onSelect: () => void ask({ title: `Remove ${p.name}?`, body: 'They are signed out and cannot open this institute any more. Comments and corrections they made stay.', action: 'Remove', danger: true }).then((yes) => yes && act(p, 'leave')) },
                  ]} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Stale problem={list.data ? list.problem : null} />
      {open && <PersonForm person={open === 'add' ? null : open} batches={batches.data?.batches ?? []} onClose={() => setOpen(null)} onSaved={(link) => { setOpen(null); if (link) setMade({ people: [link], institute }); void list.reload(); }} />}
      <LinksOnce made={made} onClose={() => setMade(null)} />
    </Shell>
  );
}

function PersonForm({ person, batches, onClose, onSaved }: { person: StaffLine | null; batches: BatchView[]; onClose: () => void; onSaved: (made: Links['people'][number] | null) => void }) {
  const { on } = useInstitute();
  const go = useAction();
  const [form, setForm] = useState({ name: person?.name ?? '', email: person?.email ?? '', phone: mobile(person?.phone), role: person?.role ?? ('teacher' as 'teacher' | 'owner') });
  const [every, setEvery] = useState(person ? person.batchIds === null : false);
  const [ids, setIds] = useState<Set<string>>(new Set(person?.batchIds ?? []));
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const err = (field: string) => (go.field === field ? go.problem ?? undefined : undefined);
  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      const batchIds = form.role === 'owner' || every ? null : [...ids];
      const { role, ...details } = form;
      if (person) {
        await api.patch(on(`/teach/staff/${person.id}`), { ...details, ...(role === 'teacher' ? { batchIds } : {}) });
        onSaved(null);
      } else {
        onSaved(await api.post<NewPerson>(on('/teach/staff'), { ...details, role, batchIds }));
      }
    });
  };
  return (
    <Modal open onClose={onClose} title={person ? `Edit ${person.name}` : 'Add someone to the staff'}>
      <form onSubmit={save} className="space-y-4">
        <Input label="Name" value={form.name} onChange={set('name')} required minLength={2} maxLength={120} error={err('name')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Email" type="email" value={form.email} onChange={set('email')} maxLength={254} error={err('email')} />
          <Input label="Mobile number" type="tel" value={form.phone} onChange={set('phone')} maxLength={30} error={err('phone')} />
        </div>
        {!person && <Select label="They are" value={form.role} onChange={set('role')} hint={form.role === 'owner' ? 'Owners can add and remove staff, and see every student.' : undefined}><option value="teacher">A teacher</option><option value="owner">Another owner</option></Select>}
        {form.role === 'teacher' && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-white/90">Which students they see</legend>
            <label className="flex items-center gap-2.5 py-1 text-[14px]"><input type="checkbox" className="h-4 w-4 accent-accent" checked={every} onChange={(e) => setEvery(e.target.checked)} />Every batch, also new ones</label>
            {!every && batches.filter((b) => !b.archived).map((b) => (
              <label key={b.id} className="flex items-center gap-2.5 py-1 text-[14px]"><input type="checkbox" className="h-4 w-4 accent-accent" checked={ids.has(b.id)} onChange={() => setIds((p) => { const n = new Set(p); if (!n.delete(b.id)) n.add(b.id); return n; })} />{b.name}</label>
            ))}
          </fieldset>
        )}
        {!['name', 'email', 'phone'].includes(go.field ?? '') && <Wrong>{go.problem}</Wrong>}
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={go.busy}>{person ? 'Save' : 'Add and make a link'}</Button></div>
      </form>
    </Modal>
  );
}
