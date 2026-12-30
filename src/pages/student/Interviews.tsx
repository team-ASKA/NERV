/** Everything that is an interview: the kinds, the companies, and what the panel knows about them. */
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { ArrowRight, Check } from 'lucide-react';
import { COMPANIES } from '../../../shared/companies';
import type { CourseKind } from '../../../shared/learning';
import type { LearnHome } from '../../../shared/views';
import { useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { Go, LinkButton, PageTitle, Rows, Section, Stage, Stale, Wrong, ago, kindOf, pending, textLink } from '../../components/parts';
import { Button } from '../../components/ui';
import { useStart } from './useStart';

const WHAT: Record<CourseKind, string> = {
  drill: 'A short one for every day, on what you are learning this week.',
  round: 'One subject for longer, with more follow-up questions.',
  mock: 'The whole thing: school science, then ship and safety, then you as a person.',
  panel: 'A captain, a chief engineer and an HR officer at one table, in the style of one company. You get one you have not met yet, or choose below.',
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
  const { allowance: a, active } = data;
  const finished = a.limit !== null && a.total >= a.limit;
  const none = finished || a.today >= a.perDay;
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
  return (
    <>
      <Stage className="mt-6">
        {active ? (
          <>
            <h2 className="font-montserrat text-[22px] font-bold tracking-[-0.02em]">You have an interview open</h2>
            <p className="mt-2 text-[15px] leading-[1.55] text-calm">{kindOf(active.plan.kind, active.plan.company)}, started {ago(active.startedAt).toLowerCase()}. Your answers so far are saved.</p>
            <LinkButton className="mt-5" size="lg" to={`/interviews/${active.id}`} rightIcon={<ArrowRight size={16} aria-hidden />}>Carry on</LinkButton>
          </>
        ) : none ? (
          <>
            <h2 className="font-montserrat text-[22px] font-bold tracking-[-0.02em]">{finished ? 'You have finished your interviews' : 'Done for today'}</h2>
            <p className="mt-2 max-w-[56ch] text-[15px] leading-[1.55] text-calm">{finished ? 'Every interview in your course is done. Practice stays open.' : 'That was today’s last one. New ones open tomorrow, and practice is always open.'}</p>
            <LinkButton className="mt-5" size="lg" to="/practice" rightIcon={<ArrowRight size={16} aria-hidden />}>Practise questions</LinkButton>
          </>
        ) : (
          <ul className="-my-2 divide-y divide-white/10">
            {data.kinds.map((k) => {
              const next = k.kind === data.next.kind;
              return (
                <li key={k.kind} className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
                  <div className="min-w-0">
                    <h2 className="text-[17px] font-semibold">{k.label}{next && <span className="ml-2 rounded-md bg-white/10 px-2 py-0.5 text-[13px] font-medium">Next in your plan</span>}</h2>
                    <p className="mt-1 max-w-[56ch] text-[14px] leading-[1.55] text-calm">{WHAT[k.kind]}</p>
                    <p className="tnum mt-1 text-[13px] text-calm">{k.questions} questions, about {k.minutes} minutes</p>
                  </div>
                  <Button className="shrink-0 self-start sm:self-center" variant={next ? 'primary' : 'secondary'} disabled={busy} aria-label={`Start: ${k.label}`} onClick={() => start({ kind: k.kind })}>Start</Button>
                </li>
              );
            })}
          </ul>
        )}
        <Wrong className="mt-4">{problem}</Wrong>
        <p className="tnum mt-6 border-t border-white/10 pt-4 text-[13px] text-calm">{a.today} of {a.perDay} interviews done today{a.limit !== null && `, ${a.total} of ${a.limit} in the course`}</p>
      </Stage>

      <Section title="Your form" note="A real panel has your form on the table and asks about your marks, your family and your hobbies. This one does the same." action={<Link to="/form" className={textLink}>{data.formFilled ? 'Look at it' : 'Fill it in'}</Link>}>
        <p className="flex items-center gap-2 text-[14px] text-calm">{data.formFilled ? <><Check size={16} className="text-success" aria-hidden /> Filled in. The interviewers have read it.</> : 'Not filled in yet. It takes about three minutes.'}</p>
      </Section>

      <Section id="companies" className="mt-10 scroll-mt-20" title="Company rooms" note="Read how a company chooses, then sit in front of its panel. This is practice in the style of each company. NERV has no connection with any of them.">
        <Rows>
          {COMPANIES.map((c) => <Go key={c.id} to={`/rooms/${c.id}`} title={c.name} detail={c.known === 'some' ? 'Candidates have reported questions' : 'Little is known about its interviews'} />)}
        </Rows>
      </Section>
      <p className="mt-6 max-w-[62ch] text-[14px] leading-[1.55] text-calm">Have you been to a real one? <Link to="/asked" className="text-white underline underline-offset-4">Write down what you were asked</Link>. It is the best help for the next person, and for you before the next round.</p>
    </>
  );
}
