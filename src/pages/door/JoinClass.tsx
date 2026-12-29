/** The class link: anyone in the room can open it, and the teacher approves who gets in. */
import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import type { ClassCheck } from '../../../shared/views';
import { api, words } from '../../api/client';
import { useAction } from '../../api/useApi';
import { Button, Input, PasswordInput } from '../../components/ui';
import { Loading, Wrong } from '../../components/parts';
import { homeOf, useSession } from '../../session/SessionContext';
import { Door, PASSWORD_HINT, doorLink } from './Door';
import { useCode } from './useCode';

export default function JoinClass() {
  const [code] = useCode();
  const { me, loading, enter, signOut } = useSession();
  const navigate = useNavigate();
  const [found, setFound] = useState<ClassCheck | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', phone: '', email: '', rollNo: '', password: '' });
  const go = useAction();

  useEffect(() => {
    if (!code) return;
    setProblem(null);
    let on = true;
    api.post<ClassCheck>('/join/class/check', { code }).then((r) => on && setFound(r), (e) => on && setProblem(words(e)));
    return () => {
      on = false;
    };
  }, [code]);

  if (me?.institute) {
    return (
      <Door title={`You are in ${me.institute.name}`} foot={<button type="button" className={doorLink} onClick={() => void signOut()}>Not you? Sign out</button>}>
        <Button size="lg" fullWidth onClick={() => navigate(homeOf(me))}>Continue</Button>
      </Door>
    );
  }
  // Typed by hand: that page takes both kinds of code.
  if (!code) return <Navigate to="/join" replace />;
  if (problem) return <Door title="This class link does not work" note={problem} foot={<><Link to="/join" className={doorLink}>Enter a code</Link> or <Link to="/login" className={doorLink}>sign in</Link></>} />;
  if (loading || !found) return <Door title="Join your class"><Loading /></Door>;

  const join = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      const { email, rollNo, ...rest } = form;
      await api.post('/join/class', me ? { code, name: form.name || me.name, rollNo } : { code, ...rest, rollNo, ...(email ? { email } : {}) });
      navigate(homeOf(await enter()), { replace: true });
    });
  };
  const err = (field: string) => (go.field === field ? go.problem ?? undefined : undefined);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  return (
    <Door
      title={found.institute}
      note={<>Join <span className="text-white">{found.batch}</span>{found.course && `, ${found.course}`}. It starts on {found.starts}. Your teacher approves each person before they can begin.</>}
      foot={me ? <button type="button" className={doorLink} onClick={() => void signOut()}>Use a different account</button> : <>Joined before? <Link to="/login" className={doorLink}>Sign in</Link></>}
    >
      <form onSubmit={join} className="space-y-4">
        <Input label="Your full name" value={form.name} onChange={set('name')} autoComplete="name" required={!me?.name} minLength={2} maxLength={120} placeholder={me?.name} hint="As it is on the class list" error={err('name')} />
        {!me && <Input label="Mobile number" value={form.phone} onChange={set('phone')} type="tel" autoComplete="tel" required maxLength={30} hint="You will sign in with this." error={err('phone')} />}
        {!me && <Input label="Email" value={form.email} onChange={set('email')} type="email" autoComplete="email" maxLength={254} hint="Optional. It helps if you forget your password." error={err('email')} />}
        <Input label="Roll number" value={form.rollNo} onChange={set('rollNo')} maxLength={40} autoComplete="off" hint="Leave it empty if you do not have one." />
        {!me && <PasswordInput label="Choose a password" value={form.password} onChange={set('password')} autoComplete="new-password" required maxLength={200} hint={PASSWORD_HINT.student} error={err('password')} />}
        {!['name', 'phone', 'email', 'password'].includes(go.field ?? '') && <Wrong>{go.problem}</Wrong>}
        <Button type="submit" size="lg" fullWidth loading={go.busy}>Ask to join</Button>
      </form>
    </Door>
  );
}
