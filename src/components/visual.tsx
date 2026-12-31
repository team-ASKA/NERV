/**
 * Shared visual language: pastel-tinted cards with crisp editorial icons,
 * color-coded status pills, icon tiles, segmented progress bars, inline
 * sparklines, KPI stat cards, and step tracks. Adapts to both light and dark.
 */
import type { ReactNode } from 'react';
import {
  AlertTriangle,
  Anchor,
  BookOpen,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Cpu,
  FlaskConical,
  Globe,
  Languages,
  Layers,
  ShieldAlert,
  Sparkles,
  UserRound,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { Area, Round } from '../../shared/rounds';
import type { Subject } from '../../shared/cet/papers';
import type { Standing } from '../../shared/learning';
import { cn } from '../lib/cn';

export type Tone = 'blue' | 'emerald' | 'violet' | 'amber' | 'rose' | 'cyan' | 'pink' | 'slate';

/** Background tint, crisp border, and foreground ink classes for each tone. */
export const TONE: Record<Tone, { soft: string; border: string; text: string; solid: string; bar: string; hex: string }> = {
  blue: {
    soft: 'bg-[rgb(var(--tint-blue))]',
    border: 'border-[rgb(var(--edge-blue))]',
    text: 'text-[rgb(var(--hue-blue))]',
    solid: 'bg-[#2563EB] text-[#fff]',
    bar: 'bg-[#2563EB]',
    hex: '#2563EB',
  },
  emerald: {
    soft: 'bg-[rgb(var(--tint-emerald))]',
    border: 'border-[rgb(var(--edge-emerald))]',
    text: 'text-[rgb(var(--hue-emerald))]',
    solid: 'bg-[#059669] text-[#fff]',
    bar: 'bg-[#10B981]',
    hex: '#10B981',
  },
  violet: {
    soft: 'bg-[rgb(var(--tint-violet))]',
    border: 'border-[rgb(var(--edge-violet))]',
    text: 'text-[rgb(var(--hue-violet))]',
    solid: 'bg-[#7C3AED] text-[#fff]',
    bar: 'bg-[#7C3AED]',
    hex: '#7C3AED',
  },
  amber: {
    soft: 'bg-[rgb(var(--tint-amber))]',
    border: 'border-[rgb(var(--edge-amber))]',
    text: 'text-[rgb(var(--hue-amber))]',
    solid: 'bg-[#D97706] text-[#fff]',
    bar: 'bg-[#F59E0B]',
    hex: '#F59E0B',
  },
  rose: {
    soft: 'bg-[rgb(var(--tint-rose))]',
    border: 'border-[rgb(var(--edge-rose))]',
    text: 'text-[rgb(var(--hue-rose))]',
    solid: 'bg-[#E11D48] text-[#fff]',
    bar: 'bg-[#F43F5E]',
    hex: '#F43F5E',
  },
  cyan: {
    soft: 'bg-[rgb(var(--tint-cyan))]',
    border: 'border-[rgb(var(--edge-cyan))]',
    text: 'text-[rgb(var(--hue-cyan))]',
    solid: 'bg-[#0284C7] text-[#fff]',
    bar: 'bg-[#0EA5E9]',
    hex: '#0EA5E9',
  },
  pink: {
    soft: 'bg-[rgb(var(--tint-pink))]',
    border: 'border-[rgb(var(--edge-pink))]',
    text: 'text-[rgb(var(--hue-pink))]',
    solid: 'bg-[#DB2777] text-[#fff]',
    bar: 'bg-[#EC4899]',
    hex: '#EC4899',
  },
  slate: {
    soft: 'bg-[rgb(var(--tint-slate))]',
    border: 'border-[rgb(var(--edge-slate))]',
    text: 'text-[rgb(var(--hue-slate))]',
    solid: 'bg-[#475569] text-[#fff]',
    bar: 'bg-[#64748B]',
    hex: '#64748B',
  },
};

export const ROUND_META: Record<Round, { tone: Tone; icon: LucideIcon; short: string }> = {
  technical: { tone: 'blue', icon: Compass, short: 'Fundamentals' },
  core: { tone: 'emerald', icon: Anchor, short: 'Ship & safety' },
  hr: { tone: 'violet', icon: UserRound, short: 'Personal' },
  panel: { tone: 'amber', icon: Users, short: 'Panel' },
};

export const AREA_TONE: Record<Area, Tone> = {
  technical: 'blue',
  core: 'emerald',
  hr: 'violet',
};

export const SUBJECT_META: Record<Subject, { tone: Tone; icon: LucideIcon }> = {
  physics: { tone: 'blue', icon: Zap },
  maths: { tone: 'violet', icon: Calculator },
  chemistry: { tone: 'emerald', icon: FlaskConical },
  english: { tone: 'pink', icon: Languages },
  gk: { tone: 'amber', icon: Globe },
  aptitude: { tone: 'cyan', icon: Cpu },
};

export const STANDING_META: Record<Standing, { label: string; tone: Tone; icon: LucideIcon }> = {
  strong: { label: 'Strong', tone: 'emerald', icon: CheckCircle2 },
  building: { label: 'Getting there', tone: 'blue', icon: Sparkles },
  weak: { label: 'Needs work', tone: 'amber', icon: AlertTriangle },
  early: { label: 'Too early', tone: 'slate', icon: Clock },
  unseen: { label: 'Not tried', tone: 'slate', icon: Layers },
};

/** Small rounded icon square for rows, headers, and cards. */
export function IconTile({ icon: Icon, tone = 'slate', size = 'md', className }: { icon: LucideIcon; tone?: Tone; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const s = size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-11 w-11 rounded-xl' : 'h-9 w-9 rounded-[10px]';
  const i = size === 'sm' ? 16 : size === 'lg' ? 20 : 18;
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center border', s, TONE[tone].soft, TONE[tone].border, TONE[tone].text, className)} aria-hidden>
      <Icon size={i} strokeWidth={1.9} />
    </span>
  );
}

/** Crisp tinted pill badge with optional icon. */
export function Pill({ tone = 'slate', icon: Icon, children, className }: { tone?: Tone; icon?: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[12px] font-medium leading-[1.35]', TONE[tone].soft, TONE[tone].border, TONE[tone].text, className)}>
      {Icon && <Icon size={12} strokeWidth={2.1} className="shrink-0" aria-hidden />}
      {children}
    </span>
  );
}

/** A topic standing pill in consistent colour + icon + label. */
export function StandingPill({ standing, short = false, className }: { standing: Standing; short?: boolean; className?: string }) {
  const m = STANDING_META[standing];
  const fullLabel: Record<Standing, string> = { strong: 'Strong', building: 'Getting there', weak: 'Needs work', early: 'Too early to say', unseen: 'Not tried' };
  return (
    <Pill tone={m.tone} icon={standing === 'unseen' ? undefined : m.icon} className={className}>
      {short ? m.label : fullLabel[standing]}
    </Pill>
  );
}

/** Safety indicator pill. */
export const SafetyPill = ({ className }: { className?: string }) => (
  <Pill tone="rose" icon={ShieldAlert} className={className}>Safety</Pill>
);

/** Crisp segmented progress bar inspired by the analytics reference cards. */
export function SegmentedBar({
  value,
  max = 100,
  segments = 10,
  tone = 'blue',
  label,
  className,
}: {
  value: number;
  max?: number;
  segments?: number;
  tone?: Tone;
  label?: string;
  className?: string;
}) {
  const ratio = max <= 0 ? 0 : Math.max(0, Math.min(1, value / max));
  const filled = ratio * segments;
  return (
    <div
      className={cn('flex items-center gap-1', className)}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
    >
      {Array.from({ length: segments }, (_, i) => {
        const part = Math.max(0, Math.min(1, filled - i));
        return (
          <span key={i} className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.09]">
            {part > 0 && <span className={cn('block h-full rounded-full transition-[width] duration-500', TONE[tone].bar)} style={{ width: `${Math.round(part * 100)}%` }} />}
          </span>
        );
      })}
    </div>
  );
}

/** Crisp inline mini bar histogram sparkline. */
export function SparkBars({ values, tone = 'blue', className }: { values: number[]; tone?: Tone; className?: string }) {
  const list = values.length ? values : [0];
  const top = Math.max(...list, 1);
  return (
    <svg viewBox={`0 0 ${Math.max(1, list.length) * 6} 28`} className={cn('h-7 w-full', className)} preserveAspectRatio="none" aria-hidden="true">
      {list.map((v, i) => {
        const h = Math.max(2, (v / top) * 26);
        const opacity = 0.45 + 0.55 * ((i + 1) / list.length);
        return <rect key={i} x={i * 6 + 0.5} y={28 - h} width={4.2} height={h} rx={1.2} fill={TONE[tone].hex} fillOpacity={opacity} />;
      })}
    </svg>
  );
}

/** Crisp inline smooth line sparkline with soft gradient fill underneath. */
export function SparkLine({ values, tone = 'blue', className }: { values: number[]; tone?: Tone; className?: string }) {
  if (values.length < 2) {
    return (
      <svg viewBox="0 0 120 28" className={cn('h-7 w-full', className)} preserveAspectRatio="none" aria-hidden="true">
        <line x1="0" x2="120" y1="18" y2="18" stroke={TONE[tone].hex} strokeWidth="2" strokeOpacity="0.35" strokeDasharray="3 4" />
      </svg>
    );
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * 116 + 2;
    const y = 24 - ((v - min) / span) * 19;
    return [x, y] as const;
  });
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${d} L${pts[pts.length - 1]![0].toFixed(1)},27 L${pts[0]![0].toFixed(1)},27 Z`;
  const last = pts[pts.length - 1]!;
  return (
    <svg viewBox="0 0 120 28" className={cn('h-7 w-full', className)} preserveAspectRatio="none" aria-hidden="true">
      <path d={area} fill={TONE[tone].hex} fillOpacity="0.12" />
      <path d={d} fill="none" stroke={TONE[tone].hex} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="2.6" fill={TONE[tone].hex} />
    </svg>
  );
}

/** Analytics-style KPI card with badge, tabular figure, sparkline, and segmented target bar. */
export function KpiCard({
  label,
  value,
  badge,
  note,
  tone = 'blue',
  progress,
  progressLabel,
  spark,
  className,
}: {
  label: string;
  value: ReactNode;
  badge?: string;
  note?: ReactNode;
  tone?: Tone;
  progress?: { value: number; max: number; caption?: string };
  progressLabel?: string;
  spark?: { kind: 'bars' | 'line'; values: number[] };
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]', className)}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-[13px] font-medium text-calm">{label}</span>
        {badge && <span className="shrink-0 rounded-full border border-border bg-primary px-2 py-0.5 text-[11px] font-medium text-calm-faint">{badge}</span>}
      </div>
      <div className="tnum mt-1.5 font-montserrat text-[26px] font-bold leading-none tracking-[-0.025em] text-white">{value}</div>
      {note && <div className="mt-1.5 text-[12px] text-calm">{note}</div>}
      {spark && (
        <div className="mt-3">
          {spark.kind === 'bars' ? <SparkBars values={spark.values} tone={tone} /> : <SparkLine values={spark.values} tone={tone} />}
        </div>
      )}
      {progress && (
        <div className="mt-auto pt-3">
          {progress.caption && <div className="tnum mb-1.5 text-[11px] font-medium text-calm-faint">{progress.caption}</div>}
          <SegmentedBar value={progress.value} max={progress.max} tone={tone} label={progressLabel ?? label} />
        </div>
      )}
    </div>
  );
}

/** Crisp bold-outlined editorial vector artwork, matching the template-card style in the reference. */
export type ArtKind =
  | 'drill'
  | 'round'
  | 'mock'
  | 'panel'
  | 'training'
  | 'mistakes'
  | 'course'
  | 'written'
  | 'companies'
  | 'form'
  | 'reports'
  | 'progress';

export function BannerArt({ kind, className }: { kind: ArtKind; className?: string }) {
  const stroke = 'rgb(var(--ink))';
  const paper = 'rgb(var(--paper))';
  return (
    <svg viewBox="0 0 88 64" fill="none" className={cn('h-[60px] w-[84px]', className)} aria-hidden="true">
      {kind === 'drill' && (
        <>
          <rect x="19" y="13" width="50" height="38" rx="6" fill={paper} stroke={stroke} strokeWidth="2.2" />
          <path d="M47 13h16a6 6 0 0 1 6 6v26a6 6 0 0 1-6 6H47V13Z" fill="#10B981" stroke={stroke} strokeWidth="2.2" />
          <line x1="27" y1="25" x2="39" y2="25" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="27" y1="33" x2="39" y2="33" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="27" y1="41" x2="35" y2="41" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M56 26l-4 7h6l-3 7" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {kind === 'round' && (
        <>
          <path d="M24 30h8l20-12v28L32 34h-8a4 4 0 0 1-4-4Z" fill="#2563EB" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M31 34l3 14" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M59 24c4 3 4 13 0 16M65 19c7 6 7 20 0 26" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {kind === 'mock' && (
        <>
          <circle cx="44" cy="32" r="18" fill="#7C3AED" stroke={stroke} strokeWidth="2.2" />
          <circle cx="44" cy="32" r="11" fill={paper} stroke={stroke} strokeWidth="2" />
          <path d="M44 10v44M22 32h44M28.5 16.5l31 31M59.5 16.5l-31 31" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          <circle cx="44" cy="32" r="4.5" fill="#7C3AED" stroke={stroke} strokeWidth="2" />
        </>
      )}
      {kind === 'panel' && (
        <>
          <rect x="16" y="34" width="56" height="16" rx="4" fill="#F59E0B" stroke={stroke} strokeWidth="2.2" />
          <circle cx="28" cy="24" r="6" fill={paper} stroke={stroke} strokeWidth="2.2" />
          <circle cx="44" cy="20" r="7" fill={paper} stroke={stroke} strokeWidth="2.2" />
          <circle cx="60" cy="24" r="6" fill={paper} stroke={stroke} strokeWidth="2.2" />
          <line x1="25" y1="42" x2="63" y2="42" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {kind === 'training' && (
        <>
          <path d="M24 41L44 19L64 36L46 47Z" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <circle cx="44" cy="19" r="7.5" fill="#7C3AED" stroke={stroke} strokeWidth="2.2" />
          <circle cx="24" cy="41" r="6" fill="#2563EB" stroke={stroke} strokeWidth="2.2" />
          <circle cx="64" cy="36" r="6" fill="#10B981" stroke={stroke} strokeWidth="2.2" />
          <circle cx="46" cy="47" r="5" fill={paper} stroke={stroke} strokeWidth="2.2" />
        </>
      )}
      {kind === 'mistakes' && (
        <>
          <circle cx="38" cy="30" r="15" fill="#F43F5E" stroke={stroke} strokeWidth="2.2" />
          <circle cx="38" cy="30" r="8.5" fill={paper} stroke={stroke} strokeWidth="2" />
          <path d="M38 25v6M38 35v0.5" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M49 41l12 11" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
        </>
      )}
      {kind === 'course' && (
        <>
          <path d="M18 19c8-3 18-3 26 3 8-6 18-6 26-3v28c-8-3-18-3-26 3-8-6-18-6-26-3V19Z" fill={paper} stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M44 22c8-6 18-6 26-3v28c-8-3-18-3-26 3V22Z" fill="#2563EB" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M25 28h11M25 35h11M52 28h11M52 35h9" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" />
        </>
      )}
      {kind === 'written' && (
        <>
          <rect x="24" y="10" width="38" height="44" rx="5" fill={paper} stroke={stroke} strokeWidth="2.2" />
          <path d="M32 22h18M32 30h22M32 38h14" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          <path d="M51 34l14-14 6 6-14 14-8 2 2-8Z" fill="#0EA5E9" stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
        </>
      )}
      {kind === 'companies' && (
        <>
          <path d="M44 13v33M33 23h22" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="44" cy="12" r="4.5" fill="#F59E0B" stroke={stroke} strokeWidth="2.1" />
          <path d="M24 34c0 12 9 18 20 18s20-6 20-18" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" fill="none" />
          <path d="M20 38l4-4 5 4M68 38l-4-4-5 4" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {kind === 'form' && (
        <>
          <rect x="18" y="14" width="52" height="36" rx="6" fill={paper} stroke={stroke} strokeWidth="2.2" />
          <circle cx="33" cy="29" r="6" fill="#10B981" stroke={stroke} strokeWidth="2" />
          <path d="M24 42c1.5-4.5 5-6 9-6s7.5 1.5 9 6" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          <line x1="48" y1="26" x2="62" y2="26" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="48" y1="33" x2="60" y2="33" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="48" y1="40" x2="57" y2="40" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}
      {kind === 'reports' && (
        <>
          <rect x="19" y="12" width="50" height="40" rx="6" fill={paper} stroke={stroke} strokeWidth="2.2" />
          <rect x="28" y="34" width="7" height="10" rx="1.5" fill="#93C5FD" stroke={stroke} strokeWidth="1.8" />
          <rect x="40.5" y="27" width="7" height="17" rx="1.5" fill="#3B82F6" stroke={stroke} strokeWidth="1.8" />
          <rect x="53" y="20" width="7" height="24" rx="1.5" fill="#1D4ED8" stroke={stroke} strokeWidth="1.8" />
        </>
      )}
      {kind === 'progress' && (
        <>
          <rect x="16" y="12" width="56" height="40" rx="6" fill={paper} stroke={stroke} strokeWidth="2.2" />
          <path d="M24 41l12-11 10 6 16-16" stroke="#10B981" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M54 20h8v8" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

/** Pastel-banner card directly inspired by the first UI reference. */
export function VisualCard({
  tone,
  art,
  badge,
  badgeIcon: BadgeIcon,
  title,
  detail,
  footer,
  className,
}: {
  tone: Tone;
  art: ArtKind;
  badge?: string;
  badgeIcon?: LucideIcon;
  title: ReactNode;
  detail: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('group flex h-full flex-col overflow-hidden rounded-[14px] border border-border bg-surface p-2 shadow-[var(--lift)] transition-all duration-150 hover:border-border-strong', className)}>
      <div className={cn('relative flex h-[98px] items-center justify-center rounded-[10px] border', TONE[tone].soft, TONE[tone].border)}>
        {badge && (
          <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full border border-border bg-surface/95 px-2 py-0.5 text-[11px] font-medium text-white shadow-sm">
            {BadgeIcon && <BadgeIcon size={11} className={TONE[tone].text} aria-hidden />}
            {badge}
          </span>
        )}
        <BannerArt kind={art} className="transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-[1.03]" />
      </div>
      <div className="flex flex-1 flex-col px-2 pb-2 pt-3">
        <div className="text-[15px] font-semibold leading-[1.3] text-white">{title}</div>
        <div className="mt-1 text-[13px] leading-[1.45] text-calm">{detail}</div>
        {footer && <div className="mt-auto pt-3">{footer}</div>}
      </div>
    </div>
  );
}

/** Reference-2 style horizontal step journey bar with colored segment tracks. */
export interface TrackStep {
  key: string;
  label: string;
  sublabel?: string;
  state: 'done' | 'active' | 'todo';
}

export function StepTrack({ steps, className }: { steps: TrackStep[]; className?: string }) {
  return (
    <div className={cn('grid gap-3', className)} style={{ gridTemplateColumns: `repeat(${Math.max(1, steps.length)}, minmax(0, 1fr))` }} aria-hidden="true">
      {steps.map((s) => (
        <div key={s.key} className="min-w-0">
          <div className={cn('h-1 w-full rounded-full', s.state === 'done' ? 'bg-white' : s.state === 'active' ? 'bg-[#F59E0B]' : 'bg-white/10')} />
          <div className="mt-2 flex items-center gap-1.5">
            {s.state === 'done' ? (
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white text-black"><Check size={10} strokeWidth={3} /></span>
            ) : s.state === 'active' ? (
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[rgb(var(--tint-amber))] text-[rgb(var(--hue-amber))] ring-1 ring-[rgb(var(--edge-amber))]"><AlertTriangle size={9} strokeWidth={2.5} /></span>
            ) : (
              <span className="h-4 w-4 shrink-0 rounded-full border border-border-strong" />
            )}
            <span className={cn('truncate text-[12px] font-medium', s.state === 'todo' ? 'text-calm-faint' : 'text-white')}>{s.label}</span>
          </div>
          {s.sublabel && <div className="mt-0.5 truncate pl-[22px] text-[11px] text-calm-faint">{s.sublabel}</div>}
        </div>
      ))}
    </div>
  );
}

/** Crisp tiny monogram badge for a company room. */
const COMPANY_TONES: readonly Tone[] = ['blue', 'emerald', 'amber', 'violet', 'cyan', 'rose', 'pink'];
export function companyTone(id: string): Tone {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return COMPANY_TONES[h % COMPANY_TONES.length]!;
}

export const defaultTopicIcon = (safety: boolean): LucideIcon => (safety ? ShieldAlert : BookOpen);

/** Crisp SVG circular progress gauge for instant visual reading without prose. */
export function RadialRing({
  value,
  max = 100,
  size = 54,
  stroke = 5.5,
  tone = 'blue',
  center,
  label,
  className,
}: {
  value: number;
  max?: number;
  size?: number;
  stroke?: number;
  tone?: Tone;
  center?: ReactNode;
  label?: string;
  className?: string;
}) {
  const ratio = max <= 0 ? 0 : Math.max(0, Math.min(1, value / max));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - ratio);
  return (
    <div
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity="0.1" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={TONE[tone].hex}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      {center !== undefined && (
        <span className="tnum absolute inset-0 flex items-center justify-center font-montserrat text-[13px] font-bold leading-none text-white">
          {center}
        </span>
      )}
    </div>
  );
}

/** 7-slot visual habit strip for streaks (replaces wordy streak captions). */
export function DayDots({ count, total = 7, tone = 'amber', label }: { count: number; total?: number; tone?: Tone; label?: string }) {
  const filled = Math.max(0, Math.min(total, count));
  return (
    <div className="flex items-center gap-1" role="meter" aria-label={label ?? `${filled} of ${total}`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={filled}>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={cn(
            'h-2.5 flex-1 rounded-[4px] transition-colors',
            i < filled ? TONE[tone].bar : 'bg-white/[0.09]',
          )}
        />
      ))}
    </div>
  );
}
