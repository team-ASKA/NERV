/** The frame around everything that happens before someone is signed in. */
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { usePageTitle } from '../../lib/usePageTitle';

export function Door({ title, note, children, foot }: { title: string; note?: ReactNode; children?: ReactNode; foot?: ReactNode }) {
  usePageTitle(title);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-primary px-4 py-10">
      <header className="mb-6"><Link to="/" className="inline-flex items-center gap-2 rounded font-montserrat text-[22px] font-bold tracking-[-0.02em] text-white"><img src="/favicon.svg" alt="" width={26} height={26} />NERV</Link></header>
      <main className="w-full max-w-[420px]">
        <div className="stage settle rounded-[14px] p-6 sm:p-8">
          <h1 className="font-montserrat text-[26px] font-bold leading-[1.15] tracking-[-0.02em] text-white">{title}</h1>
          {note && <div className="mt-2.5 text-[15px] leading-[1.55] text-calm">{note}</div>}
          {children && <div className="mt-6">{children}</div>}
        </div>
        {foot && <div className="mt-5 text-center text-[14px] leading-[1.6] text-calm">{foot}</div>}
      </main>
      <footer className="mt-8"><Link to="/privacy" className="rounded text-[13px] text-calm-faint underline-offset-4 hover:text-white hover:underline">What NERV keeps about you</Link></footer>
    </div>
  );
}

export const doorLink = 'rounded text-white underline underline-offset-4 hover:text-calm';

/** The checks are the server's. This only says them beforehand. */
export const PASSWORD_HINT = { student: 'At least 8 characters. Not your name or number.', staff: 'At least 10 characters. A few unrelated words work well.' };
