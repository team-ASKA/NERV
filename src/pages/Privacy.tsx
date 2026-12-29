/** What NERV keeps about people. The words are in shared/legal.ts. */
import { Link } from 'react-router';
import { KEPT } from '../../shared/legal';
import { textLink } from '../components/parts';
import { usePageTitle } from '../lib/usePageTitle';
import { homeOf, useSession } from '../session/SessionContext';

export default function Privacy() {
  const { me, site } = useSession();
  usePageTitle('What NERV keeps');
  return (
    <div className="min-h-dvh bg-primary">
      <header className="mx-auto flex h-16 max-w-[760px] items-center px-4 sm:px-6">
        <Link to={me ? homeOf(me) : '/'} className="inline-flex items-center gap-2 rounded font-montserrat text-[20px] font-bold tracking-[-0.02em] text-white"><img src="/favicon.svg" alt="" width={24} height={24} />NERV</Link>
      </header>
      <main id="main" tabIndex={-1} className="settle mx-auto max-w-[760px] px-4 pb-20 pt-8 outline-none sm:px-6 sm:pt-12">
        <h1 className="font-montserrat text-[32px] font-bold leading-[1.1] tracking-[-0.03em] sm:text-[40px]">What NERV keeps</h1>
        <p className="mt-4 max-w-[56ch] text-[16px] leading-[1.6] text-calm">For students, and for parents who want to know before they sign a form.</p>
        <dl className="mt-10 border-t border-white/10">
          {KEPT.map((k) => (
            <div key={k.title} className="grid gap-2 border-b border-white/10 py-6 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-8">
              <dt className="text-[16px] font-semibold">{k.title}</dt>
              <dd className="space-y-3 text-[15px] leading-[1.6] text-white/85">{k.points.map((p) => <p key={p}>{p}</p>)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-8 text-[15px] leading-[1.6] text-calm">
          Questions? Ask your institute{site.support && <> or write to <span className="text-white">{site.support}</span></>}. {me && <>Your own data is under <Link to="/settings" className={textLink}>Settings</Link>.</>}
        </p>
      </main>
    </div>
  );
}
