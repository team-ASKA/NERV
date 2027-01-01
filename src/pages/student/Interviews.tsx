/** Everything that is an interview: pastel visual cards for each format, your form, and company rooms. */
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router';
import {
  Anchor,
  ArrowRight,
  Check,
  Clock,
  Compass,
  Mic,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { COMPANIES } from '../../../shared/companies';
import type { CourseKind } from '../../../shared/learning';
import type { LearnHome } from '../../../shared/views';
import { useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { LinkButton, PageTitle, Section, Stage, Stale, Wrong, ago, kindOf, pending } from '../../components/parts';
import { ArtIcon, BannerArt, CompanyLogo, IconTile, Pill, STAGE_GLOW, SegmentedBar, TONE, type ArtKind, type Tone } from '../../components/visual';
import { Button } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useStart } from './useStart';

const WHAT: Record<CourseKind, string> = {
  drill: 'A short one for every day, on what you are learning this week.',
  round: 'One subject for longer, with more follow-up questions.',
  mock: 'The whole thing: school science, then ship and safety, then you as a person.',
  panel: 'A captain, a chief engineer and an HR officer at one table, in the style of one company.',
};

const KIND_STYLE: Record<CourseKind, { tone: Tone; art: ArtKind; tag: string; icon: typeof Mic }> = {
  drill: { tone: 'emerald', art: 'drill', tag: 'Daily', icon: Sparkles },
  round: { tone: 'blue', art: 'round', tag: 'Focused', icon: Compass },
  mock: { tone: 'violet', art: 'mock', tag: 'Full exam', icon: Mic },
  panel: { tone: 'amber', art: 'panel', tag: '3-person panel', icon: Users },
};

export default function Interviews() {
  const home = useApi<LearnHome>('/learn');
  return (
    <Shell title="Interviews">
      <PageTitle note="You talk, they ask back. Afterwards you get a report with a reason for every mark and a better answer.">Interviews</PageTitle>
      {pending(home) ?? <Content data={home.data!} />}
      <Stale problem={home.data ? home.problem : null} />
    </Shell>
  );
}

function Content({ data }: { data: LearnHome }) {
  const { hash } = useLocation();
  const { start, busy, problem } = useStart();
  const [companyQuery, setCompanyQuery] = useState('');
  const { allowance: a, active } = data;
  const finished = a.limit !== null && a.total >= a.limit;
  const none = finished || a.today >= a.perDay;
  const filteredCompanies = useMemo(() => {
    const q = companyQuery.trim().toLowerCase();
    if (!q) return COMPANIES;
    return COMPANIES.filter((c) => c.name.toLowerCase().includes(q) || c.short.toLowerCase().includes(q) || c.id.toLowerCase().includes(q));
  }, [companyQuery]);
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
  return (
    <>
      {active ? (
        <Stage className="mt-6">
          <Pill tone="amber" icon={Mic}>Open now</Pill>
          <h2 className="mt-2 font-montserrat text-[22px] font-bold tracking-[-0.02em]">You have an interview open</h2>
          <p className="mt-2 text-[15px] leading-[1.55] text-calm">{kindOf(active.plan.kind, active.plan.company)}, started {ago(active.startedAt).toLowerCase()}. Your answers so far are saved.</p>
          <LinkButton className="mt-5" size="lg" to={`/interviews/${active.id}`} rightIcon={<ArrowRight size={16} aria-hidden />}>Carry on</LinkButton>
        </Stage>
      ) : none ? (
        <Stage className="mt-6">
          <Pill tone="emerald" icon={Check}>{finished ? 'Course complete' : 'Daily limit reached'}</Pill>
          <h2 className="mt-2 font-montserrat text-[22px] font-bold tracking-[-0.02em]">{finished ? 'You have finished your interviews' : 'Done for today'}</h2>
          <p className="mt-2 max-w-[56ch] text-[15px] leading-[1.55] text-calm">{finished ? 'Every interview in your course is done. Practice stays open.' : 'That was today’s last one. New ones open tomorrow, and practice is always open.'}</p>
          <LinkButton className="mt-5" size="lg" to="/practice" rightIcon={<ArrowRight size={16} aria-hidden />}>Practise questions</LinkButton>
        </Stage>
      ) : (
        <div className="settle settle-1 mt-6">
          <div className="grid gap-4 sm:grid-cols-2">
            {data.kinds.map((k) => {
              const next = k.kind === data.next.kind;
              const style = KIND_STYLE[k.kind];
              const TagIcon = style.icon;
              return (
                <div
                  key={k.kind}
                  className={cn(
                    'group flex flex-col overflow-hidden rounded-[16px] border bg-surface p-2.5 shadow-[var(--lift)] transition-all duration-150 hover:border-border-strong',
                    next ? 'border-accent/60 ring-1 ring-accent/20' : 'border-border',
                  )}
                >
                  <div
                    className={cn(
                      'art-stage relative flex h-[144px] items-center justify-center overflow-hidden rounded-[12px] border after:pointer-events-none after:absolute after:inset-0',
                      STAGE_GLOW[style.tone],
                    )}
                  >
                    <span className="absolute left-3 top-3 z-10 inline-flex items-center gap-1 rounded-full border border-border bg-surface/90 px-2.5 py-0.5 text-[11px] font-medium text-white shadow-sm backdrop-blur-sm">
                      <TagIcon size={11} className={TONE[style.tone].text} aria-hidden />
                      {style.tag}
                    </span>
                    {next && (
                      <span className="absolute right-3 top-3 z-10 inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-semibold text-accent-on shadow-sm">
                        Next in your plan
                      </span>
                    )}
                    <BannerArt kind={style.art} className="relative z-10 h-[96px] w-[96px] transition-transform duration-200 group-hover:-translate-y-1 group-hover:scale-[1.05]" />
                  </div>
                  <div className="flex flex-1 flex-col px-2 pb-2 pt-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="text-[17px] font-semibold text-white">{k.label}</h2>
                      <Pill tone="slate" icon={Clock} className="tnum shrink-0">{k.minutes} min</Pill>
                    </div>
                    <p className="mt-1.5 text-[13.5px] leading-[1.5] text-calm">{WHAT[k.kind]}</p>
                    <div className="mt-auto flex items-center justify-end gap-3 pt-4">
                      <Button
                        size="sm"
                        variant={next ? 'primary' : 'secondary'}
                        disabled={busy}
                        aria-label={`Start: ${k.label}`}
                        rightIcon={<ArrowRight size={14} aria-hidden />}
                        onClick={() => start({ kind: k.kind })}
                      >
                        Start
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <Wrong className="mt-4">{problem}</Wrong>
        </div>
      )}

      {/* Allowance bar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-border bg-surface px-4 py-3 shadow-[var(--lift)]">
        <div className="flex items-center gap-3">
          <IconTile art="round" size="sm" />
          <p className="tnum text-[13px] font-medium text-white">
            {a.today} of {a.perDay} interviews done today
            {a.limit !== null && <span className="font-normal text-calm"> · {a.total} of {a.limit} in the course</span>}
          </p>
        </div>
        <div className="w-36">
          <SegmentedBar value={a.today} max={Math.max(1, a.perDay)} segments={Math.max(2, Math.min(8, a.perDay))} tone="violet" label="Daily interview allowance" />
        </div>
      </div>

      {/* Your form & sponsorship drive calendar */}
      <Section title="Your form & sponsorship drives" note="Keep your personal form ready for panels and track active shipping company intakes in one place.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Link to="/form" className="group flex items-center gap-3.5 rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)] transition-colors hover:border-border-strong">
            <ArtIcon kind="form" size="lg" className="shrink-0 transition-transform duration-200 group-hover:scale-[1.04]" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[15px] font-semibold text-white">Candidate form</span>
                <Pill tone={data.formFilled ? 'emerald' : 'amber'} icon={data.formFilled ? Check : Clock}>
                  {data.formFilled ? 'Filled in' : 'Not filled in yet'}
                </Pill>
              </div>
              <p className="mt-0.5 text-[13px] text-calm">{data.formFilled ? 'The interviewers have read it and ask about you.' : 'Takes about three minutes.'}</p>
            </div>
            <ArrowRight size={15} className="shrink-0 text-calm transition-transform group-hover:translate-x-0.5 group-hover:text-white" aria-hidden />
          </Link>
          <Link to="/drives" className="group flex items-center gap-3.5 rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)] transition-colors hover:border-border-strong">
            <ArtIcon kind="drives" size="lg" className="shrink-0 transition-transform duration-200 group-hover:scale-[1.04]" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[15px] font-semibold text-white">Sponsorship drives</span>
                <Pill tone="slate">16+ intakes</Pill>
              </div>
              <p className="mt-0.5 text-[13px] text-calm">Deadlines, official portals and your application tracker.</p>
            </div>
            <ArrowRight size={15} className="shrink-0 text-calm transition-transform group-hover:translate-x-0.5 group-hover:text-white" aria-hidden />
          </Link>
        </div>
      </Section>

      {/* Company rooms grid */}
      <Section id="companies" className="mt-10 scroll-mt-20" title="Company rooms" note="Read how a company chooses, then sit in front of its panel. This is practice in the style of each company. NERV has no connection with any of them.">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-xs">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-calm-faint" aria-hidden />
            <input
              type="search"
              value={companyQuery}
              onChange={(e) => setCompanyQuery(e.target.value)}
              placeholder="Search 23 companies..."
              aria-label="Search company rooms"
              className="w-full rounded-[11px] border border-border bg-input-bg py-2 pl-9 pr-8 text-[13.5px] text-white placeholder:text-calm-faint focus:border-accent focus:outline-none"
            />
            {companyQuery && (
              <button
                type="button"
                onClick={() => setCompanyQuery('')}
                aria-label="Clear company search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-calm-faint hover:text-white"
              >
                <X size={14} aria-hidden />
              </button>
            )}
          </div>
          <span className="tnum text-[12.5px] text-calm">
            {filteredCompanies.length === COMPANIES.length
              ? `${COMPANIES.length} companies`
              : `${filteredCompanies.length} of ${COMPANIES.length} companies`}
          </span>
        </div>
        {filteredCompanies.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredCompanies.map((c) => (
              <Link
                key={c.id}
                to={`/rooms/${c.id}`}
                className="group flex flex-col rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)] transition-all hover:border-border-strong"
              >
                <div className="flex items-start justify-between gap-2">
                  <CompanyLogo id={c.id} name={c.name} short={c.short} size="md" />
                  <Pill tone={c.known === 'some' ? 'emerald' : 'slate'} icon={c.known === 'some' ? Anchor : undefined}>
                    {c.known === 'some' ? 'Reported Qs' : 'Limited info'}
                  </Pill>
                </div>
                <h3 className="mt-3 text-[15px] font-semibold leading-snug text-white">{c.name}</h3>
                <p className="mt-1 text-[12.5px] text-calm">{c.known === 'some' ? 'Candidates have reported questions' : 'Little is known about its interviews'}</p>
                <span className="mt-auto inline-flex items-center gap-1 pt-3 text-[13px] font-medium text-white group-hover:translate-x-0.5 transition-transform">
                  Open room <ArrowRight size={14} aria-hidden />
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="rounded-[14px] border border-border bg-surface p-6 text-[14px] text-calm">
            No company rooms match “{companyQuery.trim()}”.
          </p>
        )}
      </Section>
      <p className="mt-6 max-w-[62ch] text-[14px] leading-[1.55] text-calm">Have you been to a real one? <Link to="/asked" className="font-medium text-white underline underline-offset-4">Write down what you were asked</Link>. It is the best help for the next person, and for you before the next round.</p>
    </>
  );
}
