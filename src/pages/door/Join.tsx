/** A personal join link: made by a teacher for one person on their list. */
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type { JoinCheck } from '../../../shared/views';
import { api, words } from '../../api/client';
import { useAction } from '../../api/useApi';
import { Button, Input, PasswordInput } from '../../components/ui';
import { Loading, Wrong, day, mobile } from '../../components/parts';
import { homeOf, useSession } from '../../session/SessionContext';
import { Door, PASSWORD_HINT, doorLink } from './Door';
import { useCode } from './useCode';

export default function Join() {
  const [code, setCode] = useCode();
  const [typed, setTyped] = useState('');
  const { me, loading, enter, signOut } = useSession();
  const navigate = useNavigate();
  const [found, setFound] = useState<JoinCheck | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const go = useAction();

  useEffect(() => {
    setFound(null);
    setProblem(null);
    if (!code) return;
    let on = true;
    api.post<JoinCheck>('/join/check', { code }).then(
      (r) => {
        if (!on) return;
        setFound(r);
        setForm((f) => ({ ...f, name: r.name }));
      },
      (e) => {
        if (!on) return;
        setProblem(words(e));
        setTyped(code);
        setCode('');
      },
    );
    return () => {
      on = false;
    };
  }, [code, setCode]);

  if (loading || (code && !found && !problem)) return <Door title="Join your institute"><Loading /></Door>;

  if (me?.institute) {
    return (
      <Door title={`You are in ${me.institute.name}`} note={<>Signed in as {me.name || me.email || me.phone}.</>} foot={<button type="button" className={doorLink} onClick={() => void signOut()}>Not you? Sign out</button>}>
        <Button size="lg" fullWidth onClick={() => navigate(homeOf(me))}>Continue</Button>
      </Door>
    );
  }

  if (!found) {
    return (
      <Door title="Join your institute" note="Type the code your teacher gave you, or open their link again." foot={me ? <button type="button" className={doorLink} onClick={() => void signOut()}>Use a different account</button> : <>Already joined? <Link to="/login" className={doorLink}>Sign in</Link></>}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const clean = typed.replace(/[^a-z0-9]/gi, '');
            // Class codes are shorter and lead to the other form.
            if (clean.length <= 8) navigate(`/class#${encodeURIComponent(clean)}`);
            else {
              setProblem(null);
              setCode(typed.trim());
            }
          }}
          className="space-y-4"
        >
          <Input label="Join code" value={typed} onChange={(e) => setTyped(e.target.value)} required minLength={6} maxLength={40} placeholder="ABCD-EFGH-JKMN" autoCapitalize="characters" autoComplete="off" spellCheck={false} className="font-mono uppercase tracking-[0.1em]" error={problem ?? undefined} />
          <Button type="submit" size="lg" fullWidth>Continue</Button>
        </form>
      </Door>
    );
  }

  const staff = found.role !== 'student';
  const about = staff ? `as ${found.role === 'owner' ? 'its owner' : 'a teacher'}` : found.batch ? `for ${found.batch.name}, starting ${day(found.batch.startsOn)}` : 'as a student';
  const join = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      await api.post('/join', me ? { code } : { code, name: form.name, password: form.password, ...(form.email ? { email: form.email } : {}), ...(form.phone ? { phone: form.phone } : {}) });
      navigate(homeOf(await enter()), { replace: true });
    });
  };
  if (me) {
    return (
      <Door title={`Join ${found.institute}`} note={`${sentenceCase(about)}. You are signed in as ${me.name || me.email || me.phone}.`} foot={<button type="button" className={doorLink} onClick={() => void signOut()}>Use a different account</button>}>
        <form onSubmit={join} className="space-y-4">
          <Wrong>{go.problem}</Wrong>
          <Button type="submit" size="lg" fullWidth loading={go.busy}>Join</Button>
        </form>
      </Door>
    );
  }
  const known = found.email ?? found.phone;
  const err = (field: string) => (go.field === field ? go.problem ?? undefined : undefined);
  return (
    <Door
      title={`Join ${found.institute}`}
      note={`${sentenceCase(about)}.`}
      foot={found.hasAccount ? <>An account with these details already exists. <Link to={`/login?next=${encodeURIComponent('/join')}`} state={{ said: 'Sign in, then open your join link again.' }} className={doorLink}>Sign in to it</Link>, then open the join link again.</> : undefined}
    >
      <form onSubmit={join} className="space-y-4">
        <Input label="Your name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" required minLength={2} maxLength={120} error={err('name')} />
        {!found.phone && <Input label="Mobile number" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} type="tel" autoComplete="tel" maxLength={30} required={!known} hint={known ? 'Optional' : 'You will sign in with this.'} error={err('phone')} />}
        {!found.email && <Input label="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} type="email" autoComplete="email" maxLength={254} required={staff && !known} hint={staff ? undefined : 'Optional. It helps if you forget your password.'} error={err('email')} />}
        <PasswordInput label="Choose a password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" required maxLength={200} hint={staff ? PASSWORD_HINT.staff : PASSWORD_HINT.student} error={err('password')} />
        {known && <p className="text-[14px] leading-[1.5] text-calm">You will sign in with <span className="text-white">{[mobile(found.phone), found.email].filter(Boolean).join(' or ')}</span>. Wrong? Ask your teacher to correct it first.</p>}
        {!['name', 'phone', 'email', 'password'].includes(go.field ?? '') && <Wrong>{go.problem}</Wrong>}
        <Button type="submit" size="lg" fullWidth loading={go.busy}>Join</Button>
      </form>
    </Door>
  );
}

const sentenceCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
