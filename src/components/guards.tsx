/**
 * What stands between a person and a page: signing in, a second factor,
 * approval, consent, a registered device. The server checks all of it on every
 * request; these explain it.
 */
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { CONSENT_POINTS, GUARDIAN_NOTE } from '../../shared/legal';
import { api, words } from '../api/client';
import { connectDevice, type DeviceState } from '../api/device';
import { useAction } from '../api/useApi';
import { homeOf, useSession } from '../session/SessionContext';
import { Shell } from './Shell';
import { AuthenticatorSetup } from './AuthenticatorSetup';
import { Loading, PageTitle, Problem, Stage, Wrong, textLink } from './parts';
import { Button, Input } from './ui';

export function SignedIn({ children }: { children: ReactNode }) {
  const { me, loading, problem, left, refresh, signOut } = useSession();
  const { pathname, search } = useLocation();
  if (loading) return <Shell><Loading /></Shell>;
  if (!me && problem) return <Shell><Problem message={problem} onRetry={() => void refresh()} /></Shell>;
  if (!me && left) return <Navigate to="/login" state={left} replace />;
  if (!me) return <Navigate to={pathname === '/dashboard' ? '/login' : `/login?next=${encodeURIComponent(pathname + search)}`} replace />;
  if (me.mfaNeeded === 'setup' && pathname !== '/settings') {
    return (
      <Shell width="narrow" title="Protect this account">
        <PageTitle note="This account can change things for every institute, so it needs an authenticator app as well as a password. You will be asked for a code each time you sign in.">Protect this account</PageTitle>
        <Stage className="mt-6"><AuthenticatorSetup onDone={() => void refresh()} /></Stage>
      </Shell>
    );
  }
  if (me.mfaNeeded === 'code') {
    return <Notice title="Sign in again" action="Sign in again" onAction={signOut}>The administrator pages open only after a code from your authenticator app.</Notice>;
  }
  return <>{children}</>;
}

/** Sends each kind of account to its own first page. */
export function Home({ student }: { student: ReactNode }) {
  const { me } = useSession();
  const home = homeOf(me);
  return home === '/dashboard' ? <>{student}</> : <Navigate to={home} replace />;
}

export function StaffOnly({ children }: { children: ReactNode }) {
  const { me } = useSession();
  return me?.role === 'owner' || me?.role === 'teacher' || me?.platformAdmin ? <>{children}</> : <Navigate to={homeOf(me)} replace />;
}
export function AdminOnly({ children, reviewer }: { children: ReactNode; reviewer?: boolean }) {
  const { me } = useSession();
  return me?.platformAdmin || (reviewer && me?.platformRole === 'reviewer') ? <>{children}</> : <Navigate to={homeOf(me)} replace />;
}

/** For pages a student may open only when everything is in order. */
export function Learner({ children }: { children: ReactNode }) {
  const { me, refresh } = useSession();
  if (me?.role !== 'student') return <Navigate to={homeOf(me)} replace />;
  if (me.memberStatus === 'requested') {
    return <Notice title="Your teacher has to let you in" action="Check again" onAction={refresh}>You have asked to join {me.institute?.name}. As soon as your teacher approves you, this page opens your course.</Notice>;
  }
  if (me.block?.code === 'consent_required') {
    return me.consentStatus === 'needed' ? <Consent /> : (
      <Notice title="Your guardian’s form is being checked" action="Check again" onAction={refresh}>
        Ask your guardian to sign the permission form and give it to your teacher. You can start as soon as your teacher confirms it.
      </Notice>
    );
  }
  if (me.block?.code === 'no_access') return <Notice title="You cannot practise right now" action="Check again" onAction={refresh}>{me.block.message}</Notice>;
  return <DeviceGate>{children}</DeviceGate>;
}

export function Notice({ title, children, action, onAction }: { title: string; children: ReactNode; action?: string; onAction?: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Shell width="narrow" title={title}>
      <Stage className="mt-4">
        <h1 className="font-montserrat text-[24px] font-bold leading-[1.2] tracking-[-0.02em]">{title}</h1>
        <div className="mt-3 max-w-[56ch] text-[15px] leading-[1.6] text-calm">{children}</div>
        {action && onAction && <Button className="mt-6" variant="secondary" loading={busy} onClick={() => { setBusy(true); void onAction().finally(() => setBusy(false)); }}>{action}</Button>}
      </Stage>
    </Shell>
  );
}

/** Opened from the home screen of an iPhone or iPad, which shares nothing with Safari. */
const onIphoneIcon = (navigator as { standalone?: boolean }).standalone === true;

function DeviceGate({ children }: { children: ReactNode }) {
  const { me, refresh } = useSession();
  // With nothing in the way, this device has shown not long ago that it is the right one.
  const [state, setState] = useState<DeviceState | 'checking' | 'error'>(me?.block === null ? 'active' : 'checking');
  const [problem, setProblem] = useState('');
  const check = useCallback(async () => {
    try {
      const s = await connectDevice();
      if (s === 'active' && me?.block) await refresh();
      setState(s);
    } catch (e) {
      setProblem(words(e));
      setState('error');
    }
  }, [me?.block, refresh]);
  useEffect(() => {
    if (me?.block?.code === 'device_required') void check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.block?.code]);
  // The teacher may be approving it at this moment: nobody should have to press a button to find out.
  useEffect(() => {
    if (state !== 'pending') return;
    const t = setInterval(() => void check(), 6_000);
    return () => clearInterval(t);
  }, [state, check]);

  if (state === 'checking') return <Shell><Loading label="Checking this device" /></Shell>;
  if (state === 'active' || state === 'not_needed') return <>{children}</>;
  if (state === 'error') return <Notice title="We could not check this device" action="Try again" onAction={check}>{problem}</Notice>;
  return (
    <Notice title={state === 'pending' ? 'This is a new device' : 'This device was removed'} action="Check again" onAction={check}>
      Your course works on the device you registered first. {state === 'pending' ? 'Your teacher sees a request for this one now, on every page they open. As soon as they allow it, your course opens here by itself, and the old device stops working.' : 'Ask your teacher if you need to use it again.'} You can still read your reports here.
      {onIphoneIcon && <span className="mt-3 block">On an iPhone the icon on the home screen counts as a device of its own. If you used NERV in Safari before, open it there again.</span>}
    </Notice>
  );
}

function Consent() {
  const { me, refresh } = useSession();
  const [adult, setAdult] = useState<boolean | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [guardianName, setGuardianName] = useState('');
  const [guardianContact, setGuardianContact] = useState('');
  const go = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      await api.post('/consent', { agreed: true, adult, ...(adult ? {} : { guardianName, guardianContact }) });
      await refresh();
    });
  };
  return (
    <Shell width="narrow" title="Before you start">
      <form onSubmit={submit}>
        <PageTitle note={me?.consentAgain ? 'The wording has changed since you agreed to it. Read it once more, then you can go on.' : `Read this once. It is about what ${me?.institute?.name ?? 'your institute'} and NERV keep.`}>{me?.consentAgain ? 'Please read this again' : 'Before your first interview'}</PageTitle>
        <ul className="mt-6 max-w-[64ch] list-disc space-y-2 pl-5 text-[15px] leading-[1.6] text-white/90 marker:text-calm-faint">
          {CONSENT_POINTS.map((p) => <li key={p}>{p}</li>)}
        </ul>
        <p className="mt-4 text-[14px]"><Link to="/privacy" className={textLink}>Everything NERV keeps, in plain words</Link></p>
        <fieldset className="mt-7">
          <legend className="text-[15px] font-semibold text-white">How old are you?</legend>
          <div className="mt-3 flex flex-wrap gap-5 text-[15px]">
            <label className="flex items-center gap-2"><input type="radio" name="age" className="h-4 w-4 accent-accent" checked={adult === true} onChange={() => setAdult(true)} />18 or older</label>
            <label className="flex items-center gap-2"><input type="radio" name="age" className="h-4 w-4 accent-accent" checked={adult === false} onChange={() => setAdult(false)} />Under 18</label>
          </div>
        </fieldset>
        {adult === false && (
          <div className="mt-5 max-w-md space-y-4">
            <p className="text-[14px] leading-[1.5] text-calm">{GUARDIAN_NOTE}</p>
            <Input label="Parent or guardian’s name" value={guardianName} onChange={(e) => setGuardianName(e.target.value)} required minLength={2} maxLength={120} />
            <Input label="Their phone number or email" value={guardianContact} onChange={(e) => setGuardianContact(e.target.value)} required minLength={6} maxLength={120} />
          </div>
        )}
        <label className="mt-6 flex items-start gap-3 text-[15px] leading-[1.5]">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-accent" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          I have read this and I agree.
        </label>
        <Wrong className="mt-4">{go.problem}</Wrong>
        <Button type="submit" size="lg" className="mt-6" loading={go.busy} disabled={!agreed || adult === null}>Continue</Button>
      </form>
    </Shell>
  );
}
