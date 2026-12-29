import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/client';
import { useAction } from '../../api/useApi';
import { Button, Input } from '../../components/ui';
import { Loading, Wrong } from '../../components/parts';
import { useSession } from '../../session/SessionContext';
import { Door, doorLink } from './Door';

export default function Forgot() {
  const { site, loading } = useSession();
  const [login, setLogin] = useState('');
  const [sent, setSent] = useState(false);
  const go = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      await api.post('/auth/forgot', { login });
      setSent(true);
    });
  };
  const back = <Link to="/login" className={doorLink}>Back to sign in</Link>;
  const byHand = (
    <>
      <p><span className="font-semibold text-white">Students:</span> ask your teacher. They can make you a link for a new password in a few seconds.</p>
      <p className="mt-3"><span className="font-semibold text-white">Teachers:</span> ask the owner of your institute.{site.support && <> Owners: write to {site.support}.</>}</p>
    </>
  );
  if (loading) return <Door title="Forgot your password?"><Loading /></Door>;
  if (!site.resetByEmail) return <Door title="Forgot your password?" note={byHand} foot={back} />;
  if (sent) {
    return (
      <Door title="Check your email" note="If that account exists and has an email address, a link is on its way. It works for 30 minutes." foot={back}>
        <div className="text-[14px] leading-[1.55] text-calm">Nothing after a few minutes? Look in your spam folder. If you joined with only a mobile number, ask your teacher for a link.</div>
      </Door>
    );
  }
  return (
    <Door title="Forgot your password?" note="Tell us how you sign in and we will email you a link." foot={back}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Email or mobile number" value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoCapitalize="none" required maxLength={254} autoFocus />
        <Wrong>{go.problem}</Wrong>
        <Button type="submit" size="lg" fullWidth loading={go.busy}>Send the link</Button>
      </form>
    </Door>
  );
}
