/** Small pieces shared by the student, teacher and admin screens. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { ArrowLeft, ArrowRight, Check, Copy } from 'lucide-react';
import type { MemberStatus, ReportStatus } from '../../shared/views';
import { companyById } from '../../shared/companies';
import type { Round } from '../../shared/rounds';
import type { SessionKind, Standing } from '../../shared/learning';
import type { Missing, ReadyState } from '../../shared/ready';
import { cn } from '../lib/cn';
import { Button, buttonClass, type ButtonProps } from './ui';

export function PageTitle({ children, note, actions, back }: { children: ReactNode; note?: ReactNode; actions?: ReactNode; back?: { to: string; label: string } }) {
  return (
    <header className="settle">
      {back && (
        <Link to={back.to} className="-ml-1 mb-3 inline-flex items-center gap-1.5 rounded px-1 text-[14px] text-calm hover:text-white">
          <ArrowLeft size={15} aria-hidden /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="font-montserrat text-[27px] font-bold leading-[1.1] tracking-[-0.02em] text-white sm:text-[32px]">{children}</h1>
          {note && <div className="mt-2 max-w-[60ch] text-[14px] leading-[1.5] text-calm">{note}</div>}
        </div>
        {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export function Section({ title, note, action, children, className, id }: { title: string; note?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn(className ?? 'mt-10')}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-[17px] font-semibold text-white">{title}</h2>
        {action}
      </div>
      {note && <div className="mt-1 max-w-[62ch] text-[14px] leading-[1.5] text-calm">{note}</div>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** The one lit panel of a page. */
export const Stage = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cn('stage settle settle-1 overflow-hidden rounded-[14px] p-4 sm:p-8', className)}>{children}</div>
);

export const Rows = ({ children, className }: { children: ReactNode; className?: string }) => (
  <ul className={cn('divide-y divide-white/10 border-y border-white/10', className)}>{children}</ul>
);

/** A row that leads somewhere. */
export const Go = ({ to, title, detail }: { to: string; title: string; detail: string }) => (
  <li>
    <Link to={to} className="flex items-center justify-between gap-4 py-3.5 hover:bg-white/[0.03]">
      <span className="min-w-0">
        <span className="block text-[15px] font-medium">{title}</span>
        <span className="block text-[13px] text-calm">{detail}</span>
      </span>
      <ArrowRight size={16} className="shrink-0 text-calm" aria-hidden />
    </Link>
  </li>
);

export const Quiet = ({ children, className }: { children: ReactNode; className?: string }) => <p className={cn('max-w-[62ch] text-[14px] leading-[1.55] text-calm', className)}>{children}</p>;

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="mt-6 space-y-3" role="status" aria-label={label}>
      <div className="h-28 animate-pulse rounded-[14px] bg-white/5" />
      <div className="h-4 w-2/3 animate-pulse rounded bg-white/5" />
      <div className="h-4 w-1/2 animate-pulse rounded bg-white/5" />
    </div>
  );
}

export function Problem({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="mt-6 rounded-[14px] border border-border bg-surface p-6">
      <p className="text-[15px] text-white" role="alert">{message}</p>
      {onRetry && <Button className="mt-4" variant="secondary" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

/** What went wrong with the last action, under the thing that did it. */
export const Wrong = ({ children, className }: { children: ReactNode; className?: string }) => (children ? <p role="alert" className={cn('text-[14px] leading-[1.5] text-danger', className)}>{children}</p> : null);

/** What to show for data that has not arrived, or null when it has. */
export function pending(a: { data: unknown; problem: string | null; reload: () => Promise<void> }): ReactNode | null {
  if (a.data) return null;
  return a.problem ? <Problem message={a.problem} onRetry={() => void a.reload()} /> : <Loading />;
}

/** Data on the screen that could not be renewed. */
export const Stale = ({ problem }: { problem: string | null }) => (problem ? <p role="alert" className="mt-3 text-[13px] text-warning">Showing what was loaded last. {problem}</p> : null);

/** A percentage as a thin line with its number. Status colour only for real status. */
export function Meter({ percent, label, className }: { percent: number | null; label: string; className?: string }) {
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? 0} aria-valuetext={percent === null ? 'Not marked' : `${percent}%`}>
        <div className="h-full rounded-full bg-accent" style={{ width: `${percent ?? 0}%` }} />
      </div>
      <span className="tnum w-12 shrink-0 text-right text-[14px] font-semibold text-white">{percent === null ? 'n/a' : `${percent}%`}</span>
    </div>
  );
}

/** A few figures in one ruled line. */
export function Figures({ items, className }: { items: Array<{ label: string; value: ReactNode; note?: ReactNode }>; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-2 gap-x-6 gap-y-5 border-y border-white/10 py-5 sm:flex sm:justify-between sm:gap-x-8', className)}>
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-[13px] text-calm">{i.label}</dt>
          <dd className="tnum mt-1 text-[24px] font-semibold leading-none tracking-[-0.01em] text-white">{i.value}</dd>
          {i.note && <dd className="mt-1.5 text-[13px] text-calm-faint">{i.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** A link that looks like a button. */
export const LinkButton = ({ variant, size, leftIcon, rightIcon, className, children, ...link }: LinkProps & Pick<ButtonProps, 'variant' | 'size' | 'rightIcon' | 'leftIcon'>) => (
  <Link {...link} className={buttonClass({ variant, size }, className)}>
    {leftIcon}
    {children}
    {rightIcon}
  </Link>
);

export const textLink = 'text-[14px] font-semibold text-white underline-offset-4 hover:underline';

/** Copies, and says so in place. */
export function CopyButton({ text, label = 'Copy', ...rest }: { text: string; label?: string } & Omit<ButtonProps, 'onClick' | 'children'>) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState('done');
    } catch {
      setState('failed');
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2_500);
  };
  return (
    <Button size="sm" variant="secondary" leftIcon={state === 'done' ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} onClick={() => void copy()} {...rest}>
      <span aria-live="polite">{state === 'done' ? 'Copied' : state === 'failed' ? 'Could not copy' : label}</span>
    </Button>
  );
}

export const STANDING: Record<Standing, { label: string; className: string }> = {
  unseen: { label: 'Not tried', className: 'text-calm-faint' },
  early: { label: 'Too early to say', className: 'text-calm' },
  weak: { label: 'Needs work', className: 'text-warning' },
  building: { label: 'Getting there', className: 'text-white' },
  strong: { label: 'Strong', className: 'text-success' },
};
/** Most in need of attention first. */
export const READY: Record<ReadyState, { label: string; note: string; className: string }> = {
  ready: { label: 'Ready', note: 'Good marks in full interviews, and nothing unsafe left open', className: 'text-success' },
  on_the_way: { label: 'On the way', note: 'Getting better, with something still missing', className: 'text-white' },
  stuck: { label: 'Stuck', note: 'Low marks, or no gain over ten interviews', className: 'text-warning' },
  early: { label: 'Too early to say', note: 'Fewer than three interviews', className: 'text-calm' },
};
const MISSING: Record<Missing, string> = {
  unsafe: 'an unsafe answer to put right', safety_topics: 'safety topics that need work', average: 'an average of 65% or more',
  full: 'two full mocks or company rooms', full_low: '65% or more in full interviews', more: 'ten interviews in all',
};
/** What stands between them and ready, in words. */
export const missingWords = (m: readonly Missing[]): string => m.map((x) => MISSING[x]).join(', ');

/** One idea on the student's map. */
export const IDEA: Record<'solid' | 'shaky' | 'gap', { label: string; className: string }> = {
  solid: { label: 'Solid', className: 'text-success' },
  shaky: { label: 'Shaky', className: 'text-warning' },
  gap: { label: 'Missing', className: 'text-danger' },
};

export const STANDING_ORDER: Standing[] = ['weak', 'building', 'early', 'strong', 'unseen'];

export const markColour = (mark: number | null) => (mark === null ? 'text-calm' : mark <= 1 ? 'text-danger' : mark === 2 ? 'text-warning' : 'text-success');
/** "Wrong or unsafe" covers two very different things; say which. */
export const markWord = (a: { mark: number | null; label: string; unsafe: boolean }) => (a.unsafe ? 'Unsafe' : a.mark === 0 ? 'Wrong' : a.label);

export const KIND: Record<SessionKind, string> = { drill: 'Daily drill', round: 'Single round', mock: 'Full mock', panel: 'Company room', retake: 'Second try' };
export const kindOf = (k: SessionKind | null | undefined, company?: string | null) => {
  const c = companyById(company);
  return !k ? 'Interview' : c ? (k === 'retake' ? `Second try, ${c.short} style` : `${c.short} style panel`) : KIND[k];
};
export const ROUND: Record<Round, string> = { technical: 'Fundamentals', core: 'Ship and safety', hr: 'Personal interview', panel: 'Panel interview' };
export const STATUS: Record<MemberStatus, string> = { invited: 'Not joined yet', requested: 'Waiting for approval', active: 'Active', paused: 'Paused', left: 'Left' };
const REPORT: Record<ReportStatus, string> = { ready: 'Too short for a score', pending: 'Being marked', failed: 'Marking failed', in_progress: 'Not finished' };
/** An interview's score in a list, or why it has none. */
export const Score = ({ of: r, className }: { of: { percent: number | null; report: ReportStatus }; className?: string }) =>
  r.percent === null ? <span className="shrink-0 text-right text-[14px] text-calm">{REPORT[r.report]}</span> : <span className={cn('tnum shrink-0 text-[15px] font-semibold', className)}>{r.percent}%</span>;

export const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

/** +919876543210 the way people write it. */
export const mobile = (v: string | null | undefined): string => (v ?? '').replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2');

/** A date, or a day like 2027-01-04, the way it is written in India. */
export function day(value: string | null | undefined, o: { year?: boolean } = {}): string {
  if (!value) return 'Never';
  const d = value.length === 10 ? new Date(`${value}T12:00:00`) : new Date(value);
  const year = o.year ?? d.getFullYear() !== new Date().getFullYear();
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) });
}
export const moment = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
export function ago(iso: string | null | undefined, never = 'Never'): string {
  if (!iso) return never;
  const days = Math.round((midnight(Date.now()) - midnight(Date.parse(iso))) / 86_400_000);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 30 ? `${days} days ago` : day(iso);
}
/** "Due today", "Due tomorrow", "3 days late". */
export function due(value: string): { text: string; late: boolean } {
  const days = Math.round((midnight(new Date(`${value}T12:00:00`).getTime()) - midnight(Date.now())) / 86_400_000);
  return { late: days < 0, text: days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : days < 0 ? `${plural(-days, 'day')} late` : days < 7 ? `Due in ${days} days` : `Due ${day(value)}` };
}
/** The day in this timezone, as the API writes it. */
export const today = (offset = 0): string => {
  const d = new Date(Date.now() + offset * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const selectClass = 'h-10 max-w-full rounded-lg border border-border bg-input-bg px-3 text-sm text-white hover:border-border-strong focus:border-accent focus:outline-none';
export const tableHead = 'border-b border-white/10 text-left text-[13px] text-calm';
