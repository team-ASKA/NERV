/** One company's room: pastel hero card, known facts as clean pill-badged rows, and the way in. */
import { useParams } from 'react-router';
import { ArrowRight, Brain, Calendar, ExternalLink, PenLine, ShieldCheck } from 'lucide-react';
import { COMPANIES_CHECKED, companyById, type Basis, type Fact } from '../../../shared/companies';
import { Shell } from '../../components/Shell';
import { LinkButton, PageTitle, Section, Wrong, day } from '../../components/parts';
import { BannerArt, CompanyLogo, Pill, STAGE_GLOW, companyTone, type Tone } from '../../components/visual';
import { Button } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useStart } from './useStart';

const BASIS: Record<Basis, { label: string; tone: Tone }> = {
  official: { label: 'Official', tone: 'emerald' },
  reported: { label: 'Candidates say', tone: 'blue' },
  ours: { label: 'Our guess', tone: 'slate' },
};

export default function CompanyRoom() {
  const { id = '' } = useParams();
  const c = companyById(id);
  const go = useStart();
  if (!c) return <Shell title="Company rooms"><PageTitle back={{ to: '/interviews', label: 'Interviews' }}>This company is not here</PageTitle></Shell>;
  const tone = companyTone(c.id);
  return (
    <Shell width="read" title={c.name}>
      <PageTitle back={{ to: '/interviews', label: 'Interviews' }} note={`Practice in the style of ${c.short}. NERV has no connection with the company, and it did not take part in this.`}>{c.name}</PageTitle>

      <div className="settle settle-1 mt-6 overflow-hidden rounded-[18px] border border-border bg-surface shadow-[var(--lift)]">
        <div className={cn('art-stage relative flex flex-wrap items-center justify-between gap-4 overflow-hidden border-b px-5 py-5 sm:px-7 after:pointer-events-none after:absolute after:inset-0', STAGE_GLOW[tone])}>
          <div className="relative z-10 flex items-center gap-3.5">
            <CompanyLogo id={c.id} name={c.name} short={c.short} size="lg" />
            <div>
              <Pill tone={c.known === 'some' ? 'emerald' : 'slate'} icon={c.known === 'some' ? ShieldCheck : undefined}>
                {c.known === 'some' ? 'Reported questions available' : 'Limited public info'}
              </Pill>
              <p className="mt-1 text-[13px] text-calm">3-person panel interview · Captain, Chief Engineer & HR</p>
            </div>
          </div>
          <BannerArt kind="companies" className="relative z-10 hidden h-[86px] w-[86px] shrink-0 sm:block" />
        </div>
        <div className="flex flex-wrap items-center gap-2.5 px-5 py-4 sm:px-7">
          <Button size="lg" loading={go.busy} rightIcon={<ArrowRight size={16} aria-hidden />} onClick={() => go.start({ kind: 'panel', company: c.id })}>Start this interview</Button>
          <LinkButton size="lg" variant="secondary" to="/form">Look at my form</LinkButton>
          <LinkButton size="sm" variant="ghost" to="/test/psychometric" leftIcon={<Brain size={14} aria-hidden />}>16PF &amp; SJT</LinkButton>
          <LinkButton size="sm" variant="ghost" to={`/test/essay?company=${encodeURIComponent(c.id)}`} leftIcon={<PenLine size={14} aria-hidden />}>300-word essay</LinkButton>
          <LinkButton size="sm" variant="ghost" to="/drives" leftIcon={<Calendar size={14} aria-hidden />}>Intake dates</LinkButton>
        </div>
      </div>
      <Wrong className="mt-3">{go.problem}</Wrong>

      <Facts title="Know this before you go in" note="Say two of these in your own words when they ask what you know about the company." facts={c.facts} />
      <Facts title="How the selection goes" facts={c.stages} />
      <Facts title="What the interview is like" facts={c.interview} />
      <p className="mt-6 max-w-[64ch] text-[13.5px] leading-[1.6] text-calm">
        Read on {day(COMPANIES_CHECKED, { year: true })}. Reports by candidates are from open web pages, and nobody has checked them. Rules and dates change with every intake, so read the current notice on{' '}
        <a href={`https://${c.site}`} target="_blank" rel="noreferrer noopener" className="font-medium text-white underline underline-offset-4">{c.site}<ExternalLink size={13} className="ml-1 inline" aria-label="Opens in a new tab" /></a>.
        No company takes a fee to give you a job. If somebody asks for one, tell your institute.
      </p>
    </Shell>
  );
}

const Facts = ({ title, note, facts }: { title: string; note?: string; facts: readonly Fact[] }) => (
  <Section title={title} note={note}>
    <ul className="space-y-2">
      {facts.map((f) => (
        <li key={f.text} className="flex flex-col gap-2 rounded-[12px] border border-border bg-surface p-3.5 shadow-[var(--lift)] sm:flex-row sm:items-start sm:gap-3.5">
          <Pill tone={BASIS[f.basis].tone} className="w-fit shrink-0 sm:mt-0.5">{BASIS[f.basis].label}</Pill>
          <span className="text-[14.5px] leading-[1.55] text-white">{f.text}</span>
        </li>
      ))}
    </ul>
  </Section>
);
