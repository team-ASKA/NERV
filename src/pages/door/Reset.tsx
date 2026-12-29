import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, words } from '../../api/client';
import { useAction } from '../../api/useApi';
import { Button, PasswordInput } from '../../components/ui';
import { Loading } from '../../components/parts';
import { homeOf, useSession } from '../../session/SessionContext';
import { Door, PASSWORD_HINT, doorLink } from './Door';
import { useCode } from './useCode';

/** Choosing a password from a link: a forgotten one, or the first one. */
export default function Reset() {
  const [token] = useCode();
  const { arrive, enter } = useSession();
  const navigate = useNavigate();
  const [who, setWho] = useState<{ name: string; staff: boolean } | null>(null);
  const [dead, setDead] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const go = useAction();

  useEffect(() => {
    if (!token) {
      // The hash is read a moment after the first render.
      const t = setTimeout(() => setDead('This page needs the full link you were sent.'), 300);
      return () => clearTimeout(t);
    }
    setDead(null);
    let on = true;
    api.post<{ name: string; staff: boolean }>('/auth/reset/check', { token }).then((r) => on && setWho(r), (e) => on && setDead(words(e)));
    return () => {
      on = false;
    };
  }, [token]);

  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      const r = await api.post<{ next: 'home' | 'login' }>('/auth/reset', { token, password });
      if (r.next === 'home') return navigate(homeOf(await enter()), { replace: true });
      await arrive();
      navigate('/login', { replace: true, state: { said: 'Your new password is saved. Sign in with it and your code.' } });
    });
  };

  if (dead) return <Door title="This link does not work" note={dead} foot={<Link to="/login" className={doorLink}>Go to sign in</Link>} />;
  if (!who) return <Door title="Choose a password"><Loading /></Door>;
  return (
    <Door title="Choose a password" note={who.name ? `For ${who.name}. You will be signed out everywhere else.` : 'You will be signed out everywhere else.'}>
      <form onSubmit={save} className="space-y-4">
        <PasswordInput label="New password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required maxLength={200} autoFocus hint={who.staff ? PASSWORD_HINT.staff : PASSWORD_HINT.student} error={go.problem ?? undefined} />
        <Button type="submit" size="lg" fullWidth loading={go.busy}>Save and continue</Button>
      </form>
    </Door>
  );
}
