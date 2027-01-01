/** The written test: pastel hero card, visual topic cards, papers, subject grid, and past results. */
import { Link } from 'react-router';
import { ArrowRight, Brain, Check, ChevronDown, Clock, FilePenLine, PenLine, Sparkles } from 'lucide-react';
import { SUBJECT_TEST, type Subject } from '../../../shared/cet/papers';
import type { CetHome, CetTopicState, StudentCustomTest } from '../../../shared/views';
import { useApi } from '../../api/useApi';
import { LineChart } from '../../components/charts';
import { LinkButton, PageTitle, Quiet, Section, Stage, Stale, Wrong, day, pending, plural, textLink } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { BannerArt, IconTile, Pill, RadialRing, STAGE_GLOW, SUBJECT_META, SegmentedBar, StandingPill, TONE, companyTone } from '../../components/visual';
import { Button } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useBegin } from './useBegin';

type Paper = CetHome['papers'][number];

export default function TestHome() {
  const home = useApi<CetHome>('/cet');
  const custom = useApi<{ tests: StudentCustomTest[] }>('/custom-tests');
  const d = home.data;
  return (
    <Shell title="Written test">
      <PageTitle note={d && !d.needed ? 'Company written tests & teacher tests.' : 'IMU-CET papers, subject drills & live teacher tests.'}>Written test</PageTitle>
      {pending(home) ?? <Content d={d!} customTests={custom.data?.tests ?? []} />}
      <Stale problem={d ? home.problem : null} />
    </Shell>
  );
}

const Topic = ({ t }: { t: CetTopicState }) => {
  const meta = SUBJECT_META[t.subject];
  const total = t.right + t.wrong;
  const pct = total > 0 ? Math.round((t.right / total) * 100) : 0;
  return (
    <li>
      <Link to={`/test/topics/${t.id}`} className="group flex h-full flex-col rounded-[12px] border border-border bg-surface p-3.5 shadow-[var(--lift)] transition-colors hover:border-border-strong">
        <div className="flex items-start justify-between gap-2">
          <IconTile icon={meta.icon} tone={meta.tone} size="sm" />
          <StandingPill standing={t.standing} short />
        </div>
        <span className="mt-2.5 block text-[14.5px] font-semibold leading-snug text-white">{t.name}</span>
        <div className="mt-auto pt-3">
          {total > 0 ? (
            <>
              <div className="tnum mb-1 flex items-center justify-between text-[11.5px] text-calm">
                <span>{t.right} of {total} right</span>
                <span className="font-semibold text-white">{pct}%</span>
              </div>
              <SegmentedBar value={pct} max={100} segments={8} tone={meta.tone} label={t.name} />
            </>
          ) : (
            <span className="inline-flex items-center gap-1 text-[12px] font-medium text-calm group-hover:text-white">
              Open topic <ArrowRight size={13} aria-hidden />
            </span>
          )}
        </div>
      </Link>
    </li>
  );
};

function Content({ d, customTests }: { d: CetHome; customTests: StudentCustomTest[] }) {
  const { begin, busy, problem } = useBegin();
  const week = d.weeks.find((w) => w.week === d.week) ?? d.weeks[0]!;
  const topic = new Map(d.topics.map((t) => [t.id, t]));
  const name = new Map(d.papers.map((p) => [p.id, p]));
  const subject = week.test.what.startsWith('subject:');
  const paper = name.get(week.test.what);
  const size = subject ? SUBJECT_TEST : paper ? { questions: paper.questions, minutes: paper.minutes, wrong: paper.wrong } : null;
  const ready = subject ? d.subjects.find((s) => `subject:${s.id}` === week.test.what)?.ready : paper?.ready;
  const weak = d.topics.filter((t) => t.standing === 'weak').sort((a, b) => b.wrong - a.wrong).slice(0, 6);
  const list = week.topics.length ? week.topics.flatMap((id) => topic.get(id) ?? []) : weak;
  const nothing = !d.topics.some((t) => t.questions > 0);
  const papers = d.past.filter((p) => p.kind === 'paper' && p.percent !== null && p.answered * 4 >= p.size).reverse();
  return (
    <>
      {d.active ? (
        <Stage className="mt-6">
          <Pill tone="amber" icon={Clock}>In progress</Pill>
          <h2 className="mt-2 font-montserrat text-[23px] font-bold tracking-[-0.02em]">You have a test open</h2>
          <p className="mt-2 text-[14.5px] text-calm">{d.active.name}. The clock is running until {new Date(d.active.endsAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.</p>
          <LinkButton className="mt-5" size="lg" to={`/test/${d.active.id}`} rightIcon={<ArrowRight size={16} aria-hidden />}>Carry on</LinkButton>
        </Stage>
      ) : nothing ? (
        <Stage className="mt-6">
          <h2 className="font-montserrat text-[23px] font-bold tracking-[-0.02em]">The questions are being checked</h2>
          <p className="mt-2 max-w-[56ch] text-[14.5px] leading-[1.55] text-calm">A teacher reads every question before you get it. You can already read the notes for each topic.</p>
        </Stage>
      ) : (
        <div className="settle settle-1 mt-6 overflow-hidden rounded-[18px] border border-border bg-surface shadow-[var(--lift)]">
          <div className={cn('art-stage relative flex flex-wrap items-center justify-between gap-4 overflow-hidden border-b px-5 py-5 sm:px-7 after:pointer-events-none after:absolute after:inset-0', STAGE_GLOW.cyan)}>
            <div className="relative z-10 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface/90 px-2.5 py-0.5 text-[12px] font-semibold text-white shadow-sm backdrop-blur-sm">
                  <Sparkles size={12} className="text-[rgb(var(--hue-violet))]" aria-hidden />
                  {d.week ? `Week ${week.week}: ${week.title}` : 'Before your course begins'}
                </span>
                {size && <Pill tone="slate" icon={Clock} className="tnum">{size.questions} Qs · {size.minutes} min</Pill>}
              </div>
              <h2 className="mt-2.5 font-montserrat text-[22px] font-bold tracking-[-0.02em] text-white sm:text-[25px]">
                {subject ? `This week’s test: ${week.test.name}` : week.test.name}
              </h2>
              {size && <p className="tnum mt-1.5 max-w-[56ch] text-[14px] leading-[1.5] text-calm">{size.questions} questions in {size.minutes} minutes{size.wrong ? `, ${size.wrong} off for a wrong answer` : ''}. Do this week’s topics first, and the test at the end of the week.</p>}
            </div>
            <BannerArt kind="written" className="relative z-10 hidden h-[92px] w-[92px] shrink-0 sm:block" />
          </div>
          <div className="flex flex-wrap items-center gap-3 px-5 py-4 sm:px-7">
            {size && <Button size="lg" loading={busy} disabled={!ready} rightIcon={<ArrowRight size={16} aria-hidden />} onClick={() => begin({ what: week.test.what, clock: { name: subject ? `the ${week.test.name} test` : week.test.name, ...size } })}>Start this test</Button>}
            {d.mistakes > 0 && <Button size="lg" variant="secondary" disabled={busy} onClick={() => begin({ what: 'mistakes' })}>Go over {plural(d.mistakes, 'mistake')}</Button>}
            {!ready && <p className="text-[13px] text-warning">Not enough questions are checked for this test yet. Practise single topics until then.</p>}
          </div>
        </div>
      )}
      <Wrong className="mt-3">{problem}</Wrong>

      <Section title="Psychometric & sponsorship essay" note="Required by Anglo-Eastern, SIMS/ESM, GEIMS, Fleet, MSC and most sponsorship sponsors.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Link to="/test/psychometric" className="group flex items-center gap-3.5 rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)] transition-colors hover:border-border-strong">
            <IconTile icon={Brain} tone="violet" size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Pill tone="violet">16PF & SJT</Pill>
                <span className="tnum text-[12px] text-calm">48 Qs · 12 scenarios</span>
              </div>
              <h3 className="mt-1.5 text-[15px] font-semibold text-white">Maritime Psychometric Prep</h3>
              <p className="mt-0.5 text-[12.5px] text-calm">STEN profile, consistency &amp; faking-good checks, plus shipboard SJT.</p>
            </div>
            <ArrowRight size={16} className="shrink-0 text-calm transition-transform group-hover:translate-x-0.5 group-hover:text-white" aria-hidden />
          </Link>
          <Link to="/test/essay" className="group flex items-center gap-3.5 rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)] transition-colors hover:border-border-strong">
            <IconTile icon={PenLine} tone="emerald" size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Pill tone="emerald">AI-graded</Pill>
                <span className="tnum text-[12px] text-calm">300 words · 20 min</span>
              </div>
              <h3 className="mt-1.5 text-[15px] font-semibold text-white">300-Word Sponsorship Essay</h3>
              <p className="mt-0.5 text-[12.5px] text-calm">Timed Anglo-Eastern &amp; SIMS essay prompts with instant rubric feedback.</p>
            </div>
            <ArrowRight size={16} className="shrink-0 text-calm transition-transform group-hover:translate-x-0.5 group-hover:text-white" aria-hidden />
          </Link>
        </div>
      </Section>

      {customTests.length > 0 && (
        <Section title="Tests from your teacher">
          <div className="grid gap-3 sm:grid-cols-2">
            {customTests.map((t) => {
              const done = Boolean(t.attempt?.finishedAt);
              const running = Boolean(t.attempt && !t.attempt.finishedAt);
              return (
                <Link
                  key={t.id}
                  to={`/test/custom/${t.id}`}
                  className={cn(
                    'group flex items-center gap-3.5 rounded-[14px] border bg-surface p-4 shadow-[var(--lift)] transition-colors hover:border-border-strong',
                    !done && t.status === 'live' ? 'border-[rgb(var(--edge-emerald))]' : 'border-border',
                  )}
                >
                  {done && t.attempt?.percent !== null && t.attempt?.percent !== undefined ? (
                    <RadialRing value={t.attempt.percent} max={100} size={48} stroke={5} tone={t.attempt.percent >= 70 ? 'emerald' : t.attempt.percent >= 45 ? 'blue' : 'amber'} center={`${t.attempt.percent}%`} label={t.title} />
                  ) : (
                    <IconTile art="bank" size="lg" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {done ? <Pill tone="slate" icon={Check}>Completed</Pill> : running ? <Pill tone="amber" icon={Clock}>In progress</Pill> : t.status === 'live' ? <Pill tone="emerald">Live</Pill> : <Pill tone="slate">Closed</Pill>}
                      <span className="tnum text-[12px] text-calm">{t.questionCount} Qs · {t.minutes}m{t.wrong ? ` · -${t.wrong}` : ''}</span>
                    </div>
                    <h3 className="mt-1.5 truncate text-[15px] font-semibold text-white">{t.title}</h3>
                    <span className="block truncate text-[12px] text-calm-faint">By {t.author}{t.dueOn ? ` · Due ${day(t.dueOn)}` : ''}</span>
                  </div>
                  <ArrowRight size={16} className="shrink-0 text-calm transition-transform group-hover:translate-x-0.5 group-hover:text-white" aria-hidden />
                </Link>
              );
            })}
          </div>
        </Section>
      )}

      {list.length > 0 && (
        <Section title={week.topics.length ? 'This week’s topics' : 'What needs work'} note="Read the note, then answer ten questions. You see the solution after each one.">
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map((t) => <Topic key={t.id} t={t} />)}</ul>
        </Section>
      )}

      {papers.length > 1 && (
        <Section title="Your papers so far" note="Marks in percent, after what wrong answers took off.">
          <div className="rounded-[16px] border border-border bg-surface p-4 shadow-[var(--lift)] sm:p-6">
            <LineChart name="Marks" max={100} format={(v) => `${v}%`} points={papers.map((p) => ({ key: p.id, label: day(p.date), value: p.percent!, note: p.name }))} />
          </div>
        </Section>
      )}

      <Papers title="Full papers" list={d.papers.filter((p) => !p.company)} begin={begin} busy={busy || Boolean(d.active)} />
      <Papers title="Tests in the style of a company" note="Companies choose who comes to the interview with a test of their own. NERV has no connection with any of them, and their questions are not known: these are ours." list={d.papers.filter((p) => p.company)} begin={begin} busy={busy || Boolean(d.active)} />

      <Section title="One subject at a time">
        <div className="space-y-2.5">
          {d.subjects.map((s) => {
            const own = d.topics.filter((t) => t.subject === s.id);
            const strong = own.filter((t) => t.standing === 'strong').length;
            const meta = SUBJECT_META[s.id];
            return (
              <details key={s.id} className="group overflow-hidden rounded-[14px] border border-border bg-surface shadow-[var(--lift)]">
                <summary className="flex cursor-pointer list-none items-center gap-3.5 px-4 py-3.5 hover:bg-primary/40">
                  <IconTile icon={meta.icon} tone={meta.tone} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-[15px] font-semibold text-white">{s.name}</span>
                      {s.best !== null && <Pill tone={meta.tone}>Best {s.best}%</Pill>}
                    </span>
                    <span className="tnum block text-[12.5px] text-calm">{strong} of {own.length} topics strong</span>
                  </span>
                  <div className="hidden w-24 sm:block">
                    <SegmentedBar value={strong} max={Math.max(1, own.length)} segments={8} tone={meta.tone} label={s.name} />
                  </div>
                  <ChevronDown size={16} className="shrink-0 text-calm transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <div className="border-t border-border bg-primary/30 p-4">
                  <div className="flex flex-wrap gap-2 pb-4">
                    <Button size="sm" variant="primary" disabled={!s.ready || busy || Boolean(d.active)} onClick={() => begin({ what: `subject:${s.id}`, clock: { name: `the ${s.name} test`, ...SUBJECT_TEST } })}>Test: {SUBJECT_TEST.questions} questions, {SUBJECT_TEST.minutes} min</Button>
                    <Button size="sm" variant="secondary" disabled={busy || !own.some((t) => t.questions)} onClick={() => begin({ what: `subject:${s.id}`, practice: true })}>Practise ten, no clock</Button>
                  </div>
                  <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">{own.map((t) => <Topic key={t.id} t={t} />)}</ul>
                </div>
              </details>
            );
          })}
        </div>
      </Section>

      <Section title="The thirteen weeks" note="The written test beside the interviews: four or five short topics a week.">
        <ol className="space-y-2">
          {d.weeks.map((w) => {
            const here = w.week === d.week;
            return (
              <li key={w.week} className={cn('flex gap-3.5 rounded-[12px] border bg-surface p-3.5 shadow-[var(--lift)]', here ? 'border-[rgb(var(--edge-cyan))]' : 'border-border')}>
                <span className={cn('tnum flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-[13px] font-bold', here ? 'border-transparent bg-accent text-accent-on' : 'border-border bg-primary text-calm')}>{w.week}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-[14.5px] font-semibold text-white">{w.title}</span>
                    {here && <Pill tone="cyan">This week</Pill>}
                  </span>
                  <span className="mt-0.5 block text-[12.5px] leading-[1.5] text-calm">{w.topics.map((id) => topic.get(id)?.name).join(', ') || 'No new topics: go back to what is weak'}</span>
                  <span className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium text-calm-faint">Test: {w.test.name}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </Section>

      <Section title="Past tests">
        {d.past.length ? (
          <ul className="space-y-2">
            {d.past.map((p) => (
              <li key={p.id}>
                <Link to={`/test/${p.id}`} className="flex items-center gap-3.5 rounded-[12px] border border-border bg-surface p-4 shadow-[var(--lift)] transition-colors hover:border-border-strong">
                  <IconTile icon={FilePenLine} tone="blue" size="sm" />
                  <span className="min-w-0 flex-1"><span className="block text-[14.5px] font-semibold text-white">{p.name}</span><span className="tnum block text-[12.5px] text-calm">{day(p.date)} · {p.answered} of {p.size} answered</span></span>
                  <span className="tnum shrink-0 text-[15px] font-bold text-white">{p.marks} <span className="font-normal text-calm">of {p.size}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <Quiet>Your results appear here after your first test.</Quiet>}
      </Section>
    </>
  );
}

const SHORT: Record<Subject, string> = { physics: 'physics', maths: 'maths', chemistry: 'chemistry', english: 'English', gk: 'general knowledge', aptitude: 'aptitude' };
const BASIS = { official: 'From the company', reported: 'As candidates and coaching sites report it', ours: 'Our own' };

function Papers({ title, note, list, begin, busy }: { title: string; note?: string; list: Paper[]; begin: ReturnType<typeof useBegin>['begin']; busy: boolean }) {
  return (
    <Section title={title} note={note}>
      <div className="grid gap-3 sm:grid-cols-2">
        {list.map((p) => {
          const tone = p.company ? companyTone(p.company) : 'cyan';
          const entries = (Object.entries(p.counts) as Array<[Subject, number]>).filter(([, n]) => n > 0);
          const total = entries.reduce((s, [, n]) => s + n, 0) || 1;
          return (
            <div key={p.id} className="flex flex-col rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]">
              <div className="flex items-start justify-between gap-2">
                <IconTile icon={FilePenLine} tone={tone} size="sm" />
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  {p.best !== null && <Pill tone="emerald">Best {p.best}%</Pill>}
                  {p.sections && p.sections.length > 0 && <Pill tone="cyan">Sectional</Pill>}
                  <Pill tone="slate" icon={Clock} className="tnum">{p.minutes}m</Pill>
                </div>
              </div>
              <h3 className="mt-3 text-[15px] font-semibold text-white">{p.name}</h3>
              <p className="tnum mt-0.5 text-[12.5px] text-calm">{p.questions} questions · {p.wrong ? `-${p.wrong} wrong` : 'no negative'}</p>
              {/* Tiny subject-mix bar */}
              <div className="mt-3 flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
                {entries.map(([s, n]) => (
                  <span key={s} className={cn('h-full rounded-full', TONE[SUBJECT_META[s].tone].bar)} style={{ width: `${(n / total) * 100}%` }} title={`${n} ${SHORT[s]}`} />
                ))}
              </div>
              <details className="mt-2">
                <summary className={cn(textLink, 'w-fit cursor-pointer list-none !text-[12.5px] !font-normal text-calm hover:text-white')}>What is in it</summary>
                <p className="mt-1.5 text-[12.5px] leading-[1.5] text-calm">{entries.map(([s, n]) => `${n} ${SHORT[s]}`).join(', ')}. {BASIS[p.basis]}: {p.note}</p>
              </details>
              <div className="mt-auto pt-3.5">
                <Button size="sm" variant={p.ready ? 'secondary' : 'ghost'} disabled={!p.ready || busy} onClick={() => begin({ what: p.id, clock: { name: p.name, questions: p.questions, minutes: p.minutes, wrong: p.wrong } })}>
                  {p.ready ? 'Start paper' : 'Not ready yet'}
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
}
