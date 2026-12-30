/** Every account on the platform: find someone who cannot get in, and help them. */
import { useEffect, useState, type FormEvent } from 'react';
import { Search } from 'lucide-react';
import type { PersonLine, PlatformRole } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { LinksOnce, type Links } from '../../components/LinksOnce';
import { Shell } from '../../components/Shell';
import { PageTitle, Quiet, Rows, STATUS, Stale, Wrong, ago, mobile, pending } from '../../components/parts';
import { Badge, Button, Input, Menu, Modal, Select, useConfirm, useToast } from '../../components/ui';
import { cn } from '../../lib/cn';

const ROLE = { owner: 'Owner', teacher: 'Teacher', student: 'Student' } as const;
const PLATFORM: Record<PlatformRole, string> = { admin: 'Administrator', reviewer: 'Reviewer' };

export default function People() {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [staff, setStaff] = useState(true);
  const [open, setOpen] = useState<'add' | PersonLine | null>(null);
  const [made, setMade] = useState<Links | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  const list = useApi<{ people: PersonLine[] }>(`/admin/people?staff=${staff && !q}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
  const go = useAction();
  const ask = useConfirm();
  const toast = useToast();
  const act = (p: PersonLine, action: 'reset-password' | 'sign-out' | 'remove-second-factor', said: string) => go.run(async () => {
    const r = await api.post<{ resetToken?: string; hours?: number }>(`/admin/people/${p.id}/${action}`);
    if (r.resetToken) setMade({ institute: p.institute ?? 'NERV', hours: r.hours, people: [{ id: p.id, name: p.name || p.email || '', phone: p.phone, email: p.email, resetToken: r.resetToken }] });
    else toast.success(said);
    await list.reload();
  });
  const change = (p: PersonLine, body: object, said: string) => go.run(async () => {
    await api.patch(`/admin/people/${p.id}`, body);
    toast.success(said);
    await list.reload();
  });
  const sure = (title: string, body: string, action: string, run: () => Promise<unknown>, danger = true) => void ask({ title, body, action, danger }).then((yes) => yes && run());
  return (
    <Shell width="wide" title="People">
      <PageTitle note="For someone who cannot get in, make them a password link. Each change here is logged." actions={<Button onClick={() => setOpen('add')}>Add a reviewer or administrator</Button>}>People</PageTitle>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <div className="min-w-[220px] flex-1"><Input aria-label="Search by name, email or number" placeholder="Search every account by name, email or number" leftIcon={<Search size={16} aria-hidden />} value={text} onChange={(e) => setText(e.target.value)} className="!py-2" /></div>
        <label className={cn('flex items-center gap-2 text-[14px]', q && 'opacity-40')}><input type="checkbox" className="h-4 w-4 accent-accent" checked={staff} disabled={Boolean(q)} onChange={(e) => setStaff(e.target.checked)} />Staff only</label>
      </div>
      <Wrong className="mt-3">{go.problem}</Wrong>
      {pending(list) ?? (list.data!.people.length === 0 ? <Quiet className="mt-6">Nobody matches.</Quiet> : (
        <Rows className="mt-4">
          {list.data!.people.map((p) => (
            <li key={`${p.id}-${p.instituteId ?? ''}`} className={cn('flex items-center justify-between gap-4 py-3.5', p.disabled && 'opacity-60')}>
              <div className="min-w-0">
                <p className="text-[15px] font-medium">{p.name || p.email}{p.you && <span className="font-normal text-calm"> (you)</span>}</p>
                <p className="truncate text-[14px] text-calm">{[p.platformRole && PLATFORM[p.platformRole], p.role && `${ROLE[p.role]} at ${p.institute}`, p.status && p.status !== 'active' && STATUS[p.status].toLowerCase()].filter(Boolean).join(', ') || 'Belongs to no institute'}</p>
                <p className="truncate text-[13px] text-calm-faint">{[p.email, mobile(p.phone), `last here ${ago(p.lastSignInAt).toLowerCase()}`].filter(Boolean).join(', ')}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {p.disabled && <Badge variant="danger">Closed</Badge>}
                {p.platformRole && !p.secondFactor && <Badge variant="warning">No authenticator app</Badge>}
                <Menu label={`More for ${p.name || p.email}`} items={[
                  { label: 'Email, number and role', onSelect: () => setOpen(p) },
                  { label: 'Make a password link', onSelect: () => void act(p, 'reset-password', '') },
                  { label: 'Sign out everywhere', onSelect: () => void act(p, 'sign-out', 'Signed out everywhere.') },
                  p.secondFactor && { label: 'Remove the authenticator app', danger: true, onSelect: () => sure('Remove their authenticator app?', 'Do this only when you are certain who is asking, for example on a call with someone you know. They can then sign in with the password alone.', 'Remove it', () => act(p, 'remove-second-factor', 'Removed.')) },
                  !p.you && (p.disabled
                    ? { label: 'Open the account again', onSelect: () => void change(p, { disabled: false }, 'Open again.') }
                    : { label: 'Close the account', danger: true, onSelect: () => sure(`Close the account of ${p.name || p.email}?`, 'They are signed out at once and cannot sign in. Nothing is deleted, and you can open it again.', 'Close it', () => change(p, { disabled: true }, 'Closed.')) }),
                ]} />
              </div>
            </li>
          ))}
        </Rows>
      ))}
      {list.data?.people.length === 100 && <Quiet className="mt-4">Showing the first 100. Search to find someone else.</Quiet>}
      <Stale problem={list.data ? list.problem : null} />
      {open && <PersonForm person={open === 'add' ? null : open} onClose={() => setOpen(null)} onSaved={(link) => { setOpen(null); if (link) setMade(link); else toast.success('Saved.'); void list.reload(); }} />}
      <LinksOnce made={made} onClose={() => setMade(null)} />
    </Shell>
  );
}

function PersonForm({ person: p, onClose, onSaved }: { person: PersonLine | null; onClose: () => void; onSaved: (made: Links | null) => void }) {
  const go = useAction();
  const [form, setForm] = useState({ name: '', email: p?.email ?? '', phone: p?.phone ?? '', role: (p ? p.platformRole ?? '' : 'reviewer') as PlatformRole | '' });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const err = (field: string) => (go.field === field ? go.problem ?? undefined : undefined);
  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      if (p) {
        await api.patch(`/admin/people/${p.id}`, { email: form.email, phone: form.phone, ...((form.role || null) === p.platformRole ? {} : { platformRole: form.role || null }) });
        onSaved(null);
      } else {
        const r = await api.post<{ id: string; resetToken: string; hours: number }>('/admin/people', { name: form.name, email: form.email, platformRole: form.role });
        onSaved({ institute: 'NERV', hours: r.hours, people: [{ id: r.id, name: form.name, email: form.email, phone: null, resetToken: r.resetToken }] });
      }
    });
  };
  return (
    <Modal open onClose={onClose} title={p ? p.name || p.email || 'Account' : 'Add a reviewer or administrator'} description={p ? 'They sign in with the email or the number.' : 'They choose their own password from the link you get.'}>
      <form onSubmit={save} className="space-y-4">
        {!p && <Input label="Name" value={form.name} onChange={set('name')} required maxLength={120} error={err('name')} />}
        <Input label="Email" type="email" value={form.email} onChange={set('email')} required={!p} maxLength={254} error={err('email')} />
        {p && <Input label="Mobile number" type="tel" value={form.phone} onChange={set('phone')} maxLength={30} error={err('phone')} />}
        <Select label="On the platform they are" value={form.role} onChange={set('role')} disabled={p?.you} hint={form.role === 'admin' ? 'Can change everything, for every institute. Needs an authenticator app.' : form.role === 'reviewer' ? 'Checks questions and lessons. Sees no students.' : undefined}>
          {p && <option value="">Nothing special</option>}
          <option value="reviewer">A reviewer</option>
          <option value="admin">An administrator</option>
        </Select>
        {!['name', 'email', 'phone'].includes(go.field ?? '') && <Wrong>{go.problem}</Wrong>}
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={go.busy}>{p ? 'Save' : 'Add and make a link'}</Button></div>
      </form>
    </Modal>
  );
}
