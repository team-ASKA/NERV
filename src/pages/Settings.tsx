/** One's own account: details, password, where it is signed in, devices, data. */
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { DeviceView, SessionsView } from '../../shared/views';
import { api, download } from '../api/client';
import { useAction, useApi } from '../api/useApi';
import { AuthenticatorSetup } from '../components/AuthenticatorSetup';
import { PASSWORD_HINT } from './door/Door';
import { Shell } from '../components/Shell';
import { Loading, PageTitle, Quiet, Rows, Section, Wrong, ago, day, pending, textLink } from '../components/parts';
import { Badge, Button, Input, Modal, PasswordInput, useConfirm, useToast } from '../components/ui';
import { largeText, setLargeText } from '../lib/textSize';
import { setTheme, useTheme } from '../lib/theme';
import { useSession } from '../session/SessionContext';

export default function Settings() {
  const { me } = useSession();
  if (!me) return <Shell><Loading /></Shell>;
  const staff = Boolean(me.platformRole) || me.role === 'owner' || me.role === 'teacher';
  return (
    <Shell width="narrow" title="Settings">
      <PageTitle note={me.institute ? `${me.institute.name}${me.batch ? `, ${me.batch.name}` : ''}` : undefined}>Settings</PageTitle>
      <Details />
      <Reading />
      <Password staff={staff} />
      {staff && <Authenticator />}
      {me.role === 'student' && <Devices />}
      <Browsers />
      <Data />
    </Shell>
  );
}

function Details() {
  const { me, refresh } = useSession();
  const [form, setForm] = useState({ name: me!.name, email: me!.email ?? '', phone: me!.phone ?? '', password: '' });
  const go = useAction();
  const toast = useToast();
  const signIn = form.email.trim() !== (me!.email ?? '') || form.phone.trim() !== (me!.phone ?? '');
  const changed = signIn || form.name.trim() !== me!.name;
  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      await api.patch('/me', { name: form.name, email: form.email, phone: form.phone, ...(signIn ? { password: form.password } : {}) });
      const now = await refresh();
      if (now) setForm({ name: now.name, email: now.email ?? '', phone: now.phone ?? '', password: '' });
      toast.success('Saved.');
    });
  };
  const err = (field: string) => (go.field === field ? go.problem ?? undefined : undefined);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  return (
    <Section title="Your details" note="You can sign in with either your email or your mobile number.">
      <form onSubmit={save} className="max-w-md space-y-4">
        <Input label="Name" value={form.name} onChange={set('name')} autoComplete="name" required minLength={2} maxLength={120} error={err('name')} />
        <Input label="Mobile number" type="tel" value={form.phone} onChange={set('phone')} autoComplete="tel" maxLength={30} error={err('phone')} />
        <Input label="Email" type="email" value={form.email} onChange={set('email')} autoComplete="email" maxLength={254} error={err('email')} />
        {signIn && <PasswordInput label="Your password" value={form.password} onChange={set('password')} autoComplete="current-password" required maxLength={200} hint="Needed to change how you sign in" error={err('password')} />}
        {!['name', 'phone', 'email', 'password'].includes(go.field ?? '') && <Wrong>{go.problem}</Wrong>}
        <Button type="submit" variant="secondary" loading={go.busy} disabled={!changed}>Save</Button>
      </form>
    </Section>
  );
}

function Reading() {
  const [on, setOn] = useState(largeText);
  const look = useTheme();
  return (
    <Section title="Reading" note="For this device only.">
      <fieldset className="mb-3 flex flex-wrap gap-x-6 gap-y-1">
        <legend className="mb-1 text-[14px] text-calm">Colours</legend>
        {(['light', 'dark'] as const).map((t) => (
          <label key={t} className="flex cursor-pointer items-center gap-2.5 py-1 text-[15px]"><input type="radio" name="look" className="h-4 w-4 accent-accent" checked={look === t} onChange={() => setTheme(t)} />{t === 'light' ? 'Light' : 'Dark'}</label>
        ))}
      </fieldset>
      <label className="flex w-fit cursor-pointer items-center gap-2.5 py-1 text-[15px]">
        <input type="checkbox" className="h-4 w-4 accent-accent" checked={on} onChange={(e) => { setOn(e.target.checked); setLargeText(e.target.checked); }} />Larger text
      </label>
    </Section>
  );
}

function Password({ staff }: { staff: boolean }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const go = useAction();
  const toast = useToast();
  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      await api.post('/auth/password', { current, password });
      setCurrent('');
      setPassword('');
      setOpen(false);
      toast.success('Password changed. Every other browser was signed out.');
    });
  };
  return (
    <Section title="Password">
      {!open ? <Button variant="secondary" onClick={() => setOpen(true)}>Change password</Button> : (
        <form onSubmit={save} className="max-w-md space-y-4">
          <PasswordInput label="Password now" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required maxLength={200} autoFocus error={go.field === 'current' ? go.problem ?? undefined : undefined} />
          <PasswordInput label="New password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required maxLength={200} hint={staff ? PASSWORD_HINT.staff : PASSWORD_HINT.student} error={go.field === 'password' ? go.problem ?? undefined : undefined} />
          {go.field !== 'current' && go.field !== 'password' && <Wrong>{go.problem}</Wrong>}
          <div className="flex gap-2"><Button type="submit" loading={go.busy}>Change it</Button><Button variant="ghost" onClick={() => { setOpen(false); go.clear(); }}>Cancel</Button></div>
        </form>
      )}
    </Section>
  );
}

function Authenticator() {
  const { me, refresh } = useSession();
  const [open, setOpen] = useState<'on' | 'off' | null>(null);
  const [form, setForm] = useState({ password: '', code: '' });
  const go = useAction();
  const toast = useToast();
  const off = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      await api.post('/auth/totp/off', form);
      setOpen(null);
      setForm({ password: '', code: '' });
      await refresh();
      toast.success('Signing in no longer asks for a code.');
    });
  };
  return (
    <Section title="Authenticator app" note={me!.hasTotp ? 'On. You are asked for a code from your phone each time you sign in.' : 'Off. With it on, a stolen password is not enough to get into this account.'}>
      {open === null && (me!.hasTotp ? <Button variant="secondary" onClick={() => setOpen('off')}>Turn it off</Button> : <Button variant="secondary" onClick={() => setOpen('on')}>Turn it on</Button>)}
      {open === 'on' && <AuthenticatorSetup onDone={() => { setOpen(null); void refresh(); }} />}
      {open === 'off' && (
        <form onSubmit={off} className="max-w-md space-y-4">
          <PasswordInput label="Your password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="current-password" required maxLength={200} autoFocus />
          <Input label="Code from the app" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={20} />
          <Wrong>{go.problem}</Wrong>
          <div className="flex gap-2"><Button type="submit" variant="danger" loading={go.busy}>Turn it off</Button><Button variant="ghost" onClick={() => { setOpen(null); go.clear(); }}>Cancel</Button></div>
        </form>
      )}
    </Section>
  );
}

function Devices() {
  const list = useApi<{ devices: Array<DeviceView & { current: boolean }> }>('/devices');
  return (
    <Section title="Your devices" note="Your course works on the device you registered. To move to a new phone, sign in there and ask your teacher to approve it.">
      {pending(list) ?? (list.data!.devices.length ? (
        <Rows>
          {list.data!.devices.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-4 py-3.5">
              <span><span className="block text-[15px]">{d.label}</span><span className="block text-[13px] text-calm">Last used {ago(d.lastSeenAt, 'never').toLowerCase()}</span></span>
              {d.current ? <Badge variant="outline">This one</Badge> : <span className="text-[14px] text-calm">{{ active: 'Registered', pending: 'Waiting for your teacher', revoked: 'Removed' }[d.status]}</span>}
            </li>
          ))}
        </Rows>
      ) : <Quiet>None yet. The first one is registered when you open your course.</Quiet>)}
    </Section>
  );
}

function Browsers() {
  const list = useApi<SessionsView>('/auth/sessions');
  const go = useAction();
  const { refresh } = useSession();
  const sessions = list.data?.sessions ?? [];
  const end = (id: string) => void go.run(async () => {
    await api.delete(`/auth/sessions/${id}`);
    await list.reload();
    await refresh();
  });
  return (
    <Section title="Where you are signed in" action={sessions.length > 1 && <Button size="sm" variant="secondary" loading={go.busy} onClick={() => void go.run(async () => { await api.post('/auth/sessions/end-others'); await list.reload(); })}>Sign out everywhere else</Button>}>
      {pending(list) ?? (
        <Rows>
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-4 py-3.5">
              <span><span className="block text-[15px]">{s.what}</span><span className="block text-[13px] text-calm">Since {day(s.since)}, last used {ago(s.lastSeenAt).toLowerCase()}</span></span>
              {s.current ? <Badge variant="outline">This one</Badge> : <Button size="sm" variant="ghost" disabled={go.busy} onClick={() => end(s.id)}>Sign out</Button>}
            </li>
          ))}
        </Rows>
      )}
      <Wrong className="mt-3">{go.problem}</Wrong>
    </Section>
  );
}

function Data() {
  const { me, gone } = useSession();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const save = useAction();
  const erase = useAction();
  const ask = useConfirm();
  const remove = (e: FormEvent) => {
    e.preventDefault();
    void erase.run(async () => {
      if (!(await ask({ title: 'Delete your account?', body: 'This cannot be undone.', action: 'Delete it', danger: true }))) return;
      await api.delete('/me', { password });
      gone('Your account is deleted, with everything you said and every report.');
    });
  };
  return (
    <Section title="Your data" note={<>{me!.role === 'student' && 'NERV keeps what you said as text, your marks and your reports. It does not keep recordings of your voice. '}<Link to="/privacy" className={textLink}>What NERV keeps</Link></>}>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" loading={save.busy} onClick={() => void save.run(() => download('/me/export', 'my-nerv-data.json'))}>Download everything</Button>
        <Button variant="ghost" className="!text-danger" onClick={() => setOpen(true)}>Delete my account</Button>
      </div>
      <Wrong className="mt-3">{save.problem}</Wrong>
      <Modal open={open} onClose={() => { setOpen(false); setPassword(''); erase.clear(); }} title="Delete my account" size="sm">
        <form onSubmit={remove} className="space-y-4">
          <p className="text-[14px] leading-[1.55] text-calm">Your interviews, answers, marks and reports are erased{me!.institute ? `, and your place at ${me!.institute.name} is given up` : ''}. Download them first if you may want them.</p>
          <PasswordInput label="Your password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required maxLength={200} />
          <Wrong>{erase.problem}</Wrong>
          <Button type="submit" variant="danger" fullWidth loading={erase.busy}>Delete my account</Button>
        </form>
      </Modal>
    </Section>
  );
}
