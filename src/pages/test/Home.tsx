/** The written test: what to do this week, papers against the clock, subjects and topics, and past results. */
import { Link } from 'react-router';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { SUBJECT_TEST, type Subject } from '../../../shared/cet/papers';
import type { CetHome, CetTopicState } from '../../../shared/views';
import { useApi } from '../../api/useApi';
import { LineChart } from '../../components/charts';
import { LinkButton, PageTitle, Quiet, Rows, STANDING, Section, Stage, Stale, Wrong, day, pending, plural, textLink } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { Button } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useBegin } from './useBegin';

type Paper = CetHome['papers'][number];

export default function TestHome() {
  const home = useApi<CetHome>('/cet');
  const d = home.data;
  return (
    <Shell title="Written test">
      <PageTitle note={d && !d.needed ? 'Your course does not need IMU-CET, but most companies hold a written test before the interview. Practise for that here.' : 'IMU-CET is a computer test with 200 questions, and no interview. The companies hold the interview: practise that from Home.'}>Written test</PageTitle>
      {pending(home) ?? <Content d={d!} />}
      <Stale problem={d ? home.problem : null} />
    </Shell>
  );
}

const Topic = ({ t }: { t: CetTopicState }) => (
  <li>
    <Link to={`/test/topics/${t.id}`} className="flex items-center justify-between gap-4 py-3 hover:bg-white/[0.03]">
      <span className="min-w-0">
        <span className="block text-[15px] font-medium">{t.name}</span>
        <span className={cn('block text-[13px]', STANDING[t.standing].className)}>{STANDING[t.standing].label}{t.right + t.wrong > 0 && <span className="tnum text-calm">, {t.right} of {t.right + t.wrong} right</span>}</span>
      </span>
      <ArrowRight size={16} className="shrink-0 text-calm" aria-hidden />
    </Link>
  </li>
);

function Content({ d }: { d: CetHome }) {
  const { begin, busy, problem } = useBegin();
  const week = d.weeks.find((w) => w.week === d.week) ?? d.weeks[0]!;
  const topic = new Map(d.topics.map((t) => [t.id, t]));
  const name = new Map(d.papers.map((p) => [p.id, p]));
  const subject = week.test.what.startsWith('subject:');
  const paper = name.get(week.test.what);
  const size = subject ? SUBJECT_TEST : paper ? { questions: paper.questions, minutes: paper.minutes, wrong: paper.wrong } : null;
  const ready = subject ? d.subjects.find((s) => `subject:${s.id}` === week.test.what)?.ready : paper?.ready;
  const weak = d.topics.filter((t) => t.standing === 'weak').sort((a, b) => b.wrong - a.wrong).slice(0, 5);
  const list = week.topics.length ? week.topics.flatMap((id) => topic.get(id) ?? []) : weak;
  const nothing = !d.topics.some((t) => t.questions > 0);
  const papers = d.past.filter((p) => p.kind === 'paper' && p.percent !== null && p.answered * 4 >= p.size).reverse();
  return (
    <>
      <Stage className="mt-6">
        {d.active ? (
          <>
            <h2 className="font-montserrat text-[24px] font-bold tracking-[-0.02em]">You have a test open</h2>
            <p className="mt-2 text-[15px] text-calm">{d.active.name}. The clock is running until {new Date(d.active.endsAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.</p>
            <LinkButton className="mt-6" size="lg" to={`/test/${d.active.id}`} rightIcon={<ArrowRight size={16} aria-hidden />}>Carry on</LinkButton>
          </>
        ) : nothing ? (
          <>
            <h2 className="font-montserrat text-[24px] font-bold tracking-[-0.02em]">The questions are being checked</h2>
            <p className="mt-2 max-w-[56ch] text-[15px] leading-[1.55] text-calm">A teacher reads every question before you get it. You can already read the notes for each topic.</p>
          </>
        ) : (
          <>
            <p className="text-[14px] text-calm">{d.week ? `Week ${week.week}: ${week.title}` : 'Before your course begins'}</p>
            <h2 className="mt-1.5 font-montserrat text-[24px] font-bold tracking-[-0.02em]">{subject ? `This week’s test: ${week.test.name}` : week.test.name}</h2>
            {size && <p className="tnum mt-2 max-w-[56ch] text-[15px] leading-[1.55] text-calm">{size.questions} questions in {size.minutes} minutes{size.wrong ? `, ${size.wrong} off for a wrong answer` : ''}. Do this week’s topics first, and the test at the end of the week.</p>}
            <div className="mt-6 flex flex-wrap gap-3">
              {size && <Button size="lg" loading={busy} disabled={!ready} rightIcon={<ArrowRight size={16} aria-hidden />} onClick={() => begin({ what: week.test.what, clock: { name: subject ? `the ${week.test.name} test` : week.test.name, ...size } })}>Start this test</Button>}
              {d.mistakes > 0 && <Button size="lg" variant="ghost" disabled={busy} onClick={() => begin({ what: 'mistakes' })}>Go over {plural(d.mistakes, 'mistake')}</Button>}
            </div>
            {!ready && <p className="mt-3 text-[13px] text-warning">Not enough questions are checked for this test yet. Practise single topics until then.</p>}
          </>
        )}
        <Wrong className="mt-4">{problem}</Wrong>
      </Stage>

      {list.length > 0 && (
        <Section title={week.topics.length ? 'This week’s topics' : 'What needs work'} note="Read the note, then answer ten questions. You see the solution after each one.">
          <Rows>{list.map((t) => <Topic key={t.id} t={t} />)}</Rows>
        </Section>
      )}

      {papers.length > 1 && (
        <Section title="Your papers so far" note="Marks in percent, after what wrong answers took off.">
          <LineChart name="Marks" max={100} format={(v) => `${v}%`} points={papers.map((p) => ({ key: p.id, label: day(p.date), value: p.percent!, note: p.name }))} />
        </Section>
      )}

      <Papers title="Full papers" list={d.papers.filter((p) => !p.company)} begin={begin} busy={busy || Boolean(d.active)} />
      <Papers title="Tests in the style of a company" note="Companies choose who comes to the interview with a test of their own. NERV has no connection with any of them, and their questions are not known: these are ours." list={d.papers.filter((p) => p.company)} begin={begin} busy={busy || Boolean(d.active)} />

      <Section title="One subject at a time">
        {d.subjects.map((s) => {
          const own = d.topics.filter((t) => t.subject === s.id);
          const strong = own.filter((t) => t.standing === 'strong').length;
          return (
            <details key={s.id} className="group border-t border-white/10 last:border-b">
              <summary className="flex cursor-pointer list-none items-center gap-4 py-3.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">{s.name}</span>
                  <span className="tnum block text-[13px] text-calm">{strong} of {own.length} topics strong{s.best !== null && `, best test ${s.best}%`}</span>
                </span>
                <ChevronDown size={16} className="shrink-0 text-calm transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <div className="pb-5">
                <div className="flex flex-wrap gap-2 pb-3">
                  <Button size="sm" variant="secondary" disabled={!s.ready || busy || Boolean(d.active)} onClick={() => begin({ what: `subject:${s.id}`, clock: { name: `the ${s.name} test`, ...SUBJECT_TEST } })}>Test: {SUBJECT_TEST.questions} questions, {SUBJECT_TEST.minutes} minutes</Button>
                  <Button size="sm" variant="ghost" disabled={busy || !own.some((t) => t.questions)} onClick={() => begin({ what: `subject:${s.id}`, practice: true })}>Practise ten, no clock</Button>
                </div>
                <Rows>{own.map((t) => <Topic key={t.id} t={t} />)}</Rows>
              </div>
            </details>
          );
        })}
      </Section>

      <Section title="The thirteen weeks" note="The written test beside the interviews: four or five short topics a week.">
        <ol className="divide-y divide-white/10 border-y border-white/10">
          {d.weeks.map((w) => (
            <li key={w.week} className="flex gap-4 py-3">
              <span className={cn('tnum w-6 shrink-0 text-[15px] font-semibold', w.week === d.week ? 'text-white' : 'text-calm-faint')}>{w.week}</span>
              <span className="min-w-0">
                <span className="block text-[15px] font-medium">{w.title}{w.week === d.week && <span className="font-normal text-calm">, this week</span>}</span>
                <span className="block text-[13px] leading-[1.55] text-calm">{w.topics.map((id) => topic.get(id)?.name).join(', ') || 'No new topics: go back to what is weak'}</span>
                <span className="block text-[13px] text-calm">Test: {w.test.name}</span>
              </span>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Past tests">
        {d.past.length ? (
          <Rows>
            {d.past.map((p) => (
              <li key={p.id}>
                <Link to={`/test/${p.id}`} className="flex items-center justify-between gap-4 py-3.5 hover:bg-white/[0.03]">
                  <span className="min-w-0"><span className="block text-[15px] font-medium">{p.name}</span><span className="tnum block text-[13px] text-calm">{day(p.date)}, {p.answered} of {p.size} answered</span></span>
                  <span className="tnum shrink-0 text-[15px] font-semibold">{p.marks} <span className="font-normal text-calm">of {p.size}</span></span>
                </Link>
              </li>
            ))}
          </Rows>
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
      <Rows>
        {list.map((p) => (
          <li key={p.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 py-4">
            <div className="min-w-0 flex-1 basis-72">
              <p className="text-[15px] font-medium">{p.name}</p>
              <p className="tnum mt-0.5 text-[14px] text-calm">{p.questions} questions, {p.minutes} minutes, {p.wrong ? `${p.wrong} off for a wrong answer` : 'nothing off'}{p.best !== null && <span className="text-white">. Best so far {p.best}%</span>}</p>
              <details className="mt-1">
                <summary className={cn(textLink, 'w-fit cursor-pointer list-none !text-[13px] !font-normal text-calm hover:text-white')}>What is in it</summary>
                <p className="mt-1.5 max-w-[62ch] text-[14px] leading-[1.55] text-calm">{(Object.entries(p.counts) as Array<[Subject, number]>).map(([s, n]) => `${n} ${SHORT[s]}`).join(', ')}. {BASIS[p.basis]}: {p.note}</p>
              </details>
            </div>
            <Button size="sm" variant="secondary" disabled={!p.ready || busy} onClick={() => begin({ what: p.id, clock: { name: p.name, questions: p.questions, minutes: p.minutes, wrong: p.wrong } })}>{p.ready ? 'Start' : 'Not ready yet'}</Button>
          </li>
        ))}
      </Rows>
    </Section>
  );
}

