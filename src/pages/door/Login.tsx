import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { api } from '../../api/client';
import { useAction } from '../../api/useApi';
import { Button, Input, PasswordInput } from '../../components/ui';
import { Wrong } from '../../components/parts';
import { homeOf, useSession } from '../../session/SessionContext';
import { Door, doorLink } from './Door';

/** Only addresses inside this site. "//evil.example" and "/\evil" are not. */
const inside = (to: string | null): string | null => (to && /^\/(?![/\\])/.test(to) && !to.startsWith('/login') ? to : null);

export default function Login() {
  const { me, loading, enter } = useSession();
  const [params] = useSearchParams();
  const next = inside(params.get('next'));
  const said = (useLocation().state as { said?: string } | null)?.said;
  const navigate = useNavigate();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [ticket, setTicket] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const go = useAction();
  const codeField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ticket) codeField.current?.focus();
  }, [ticket]);

  if (!loading && me) return <Navigate to={next ?? homeOf(me)} replace />;

  const goIn = async () => {
    const now = await enter();
    navigate(next ?? homeOf(now), { replace: true });
  };
  const signIn = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      const r = await api.post<{ next: 'home' } | { next: 'code'; ticket: string }>('/auth/login', { login, password });
      if (r.next === 'code') setTicket(r.ticket);
      else await goIn();
    });
  };
  const second = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      await api.post('/auth/code', { ticket, code });
      await goIn();
    });
  };

  if (ticket) {
    return (
      <Door title="Enter your code" note="Open your authenticator app and type the six digits it shows for NERV.">
        <form onSubmit={second} className="space-y-4">
          <Input ref={codeField} label="Code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={20} className="tnum text-center font-mono !text-[20px] tracking-[0.3em]" />
          <Wrong>{go.problem}</Wrong>
          <Button type="submit" size="lg" fullWidth loading={go.busy}>Continue</Button>
        </form>
        <p className="mt-5 text-[14px] leading-[1.55] text-calm">Lost the app? Type one of your recovery codes instead.</p>
        <button type="button" className={`${doorLink} mt-3 text-[14px]`} onClick={() => { setTicket(null); setCode(''); setPassword(''); go.clear(); }}>Start again</button>
      </Door>
    );
  }
  return (
    <Door title="Sign in" note={said} foot={<>New here? Open the join link your teacher sent you, or <Link to="/join" className={doorLink}>enter your code</Link>.</>}>
      <form onSubmit={signIn} className="space-y-4">
        <Input label="Email or mobile number" value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required maxLength={254} autoFocus error={go.field === 'login' ? go.problem ?? undefined : undefined} />
        <PasswordInput label="Password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required maxLength={200} />
        {go.field !== 'login' && <Wrong>{go.problem}</Wrong>}
        <Button type="submit" size="lg" fullWidth loading={go.busy}>Sign in</Button>
      </form>
      <Link to="/forgot" className={`${doorLink} mt-5 inline-block text-[14px]`}>Forgot your password?</Link>
    </Door>
  );
}
