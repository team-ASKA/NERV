/** Company rooms: choose whose selection to practise, and read what is known about it. */
import { Link, useParams } from 'react-router';
import { ArrowRight, ExternalLink } from 'lucide-react';
import { COMPANIES, COMPANIES_CHECKED, companyById, type Basis, type Fact } from '../../../shared/companies';
import type { FormView } from '../../../shared/views';
import { useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { LinkButton, PageTitle, Rows, Section, Stage, Wrong, day } from '../../components/parts';
import { Button } from '../../components/ui';
import { useStart } from './useStart';

export function Rooms() {
  const form = useApi<FormView>('/form');
  const empty = form.data && !Object.keys(form.data.form).length;
  return (
    <Shell title="Company rooms">
      <PageTitle back={{ to: '/dashboard', label: 'Home' }} note="An interview in the style of one company: a captain, a chief engineer and a crewing manager at one table, ten questions, about 20 minutes. NERV has no connection with any of these companies.">Company rooms</PageTitle>
      <Stage className="mt-6">
        <h2 className="text-[17px] font-semibold">{empty ? 'First, fill in your form' : 'Your form'}</h2>
        <p className="mt-2 max-w-[58ch] text-[15px] leading-[1.55] text-calm">A real panel has your form on the table and asks about your marks, your family and your hobbies. {empty ? 'Fill in yours, and this panel does the same.' : 'This panel does the same.'}</p>
        <LinkButton className="mt-4" variant={empty ? 'primary' : 'secondary'} to="/form">{empty ? 'Fill in my form' : 'Look at my form'}</LinkButton>
      </Stage>
      <Section title="Choose a company">
        <Rows>
          {COMPANIES.map((c) => (
            <li key={c.id}>
              <Link to={`/rooms/${c.id}`} className="flex items-center justify-between gap-4 py-4 hover:bg-white/[0.03]">
                <span className="min-w-0">
                  <span className="block text-[15px] font-medium">{c.name}</span>
                  <span className="block text-[13px] text-calm">{c.known === 'some' ? 'Candidates have reported questions' : 'Little is known about its interviews'}</span>
                </span>
                <ArrowRight size={16} className="shrink-0 text-calm" aria-hidden />
              </Link>
            </li>
          ))}
        </Rows>
      </Section>
      <p className="mt-6 max-w-[62ch] text-[14px] leading-[1.55] text-calm">Have you been to a real one? <Link to="/asked" className="text-white underline underline-offset-4">Write down what you were asked</Link>. It is the best help for the next person, and for you before the next round.</p>
    </Shell>
  );
}

const BASIS: Record<Basis, string> = { official: 'From the company', reported: 'Candidates say', ours: 'Our guess' };

export function CompanyRoom() {
  const { id = '' } = useParams();
  const c = companyById(id);
  const go = useStart();
  if (!c) return <Shell title="Company rooms"><PageTitle back={{ to: '/rooms', label: 'Company rooms' }}>This company is not here</PageTitle></Shell>;
  return (
    <Shell width="read" title={c.name}>
      <PageTitle back={{ to: '/rooms', label: 'Company rooms' }} note={`Practice in the style of ${c.short}. NERV has no connection with the company, and it did not take part in this.`}>{c.name}</PageTitle>
      <div className="settle settle-1 mt-6 flex flex-wrap items-center gap-3">
        <Button size="lg" loading={go.busy} rightIcon={<ArrowRight size={16} aria-hidden />} onClick={() => go.start({ kind: 'panel', company: c.id })}>Start this interview</Button>
        <LinkButton size="lg" variant="ghost" to="/form">Look at my form</LinkButton>
      </div>
      <Wrong className="mt-3">{go.problem}</Wrong>
      <Facts title="Know this before you go in" note="Say two of these in your own words when they ask what you know about the company." facts={c.facts} />
      <Facts title="How the selection goes" facts={c.stages} />
      <Facts title="What the interview is like" facts={c.interview} />
      <p className="mt-6 max-w-[64ch] text-[14px] leading-[1.6] text-calm">
        Read on {day(COMPANIES_CHECKED, { year: true })}. Reports by candidates are from open web pages, and nobody has checked them. Rules and dates change with every intake, so read the current notice on{' '}
        <a href={`https://${c.site}`} target="_blank" rel="noreferrer noopener" className="text-white underline underline-offset-4">{c.site}<ExternalLink size={13} className="ml-1 inline" aria-label="Opens in a new tab" /></a>.
        No company takes a fee to give you a job. If somebody asks for one, tell your institute.
      </p>
    </Shell>
  );
}

const Facts = ({ title, note, facts }: { title: string; note?: string; facts: readonly Fact[] }) => (
  <Section title={title} note={note}>
    <Rows>
      {facts.map((f) => (
        <li key={f.text} className="grid gap-x-6 gap-y-0.5 py-3 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
          <span className={f.basis === 'official' ? 'text-[13px] text-calm' : 'text-[13px] text-calm-faint'}>{BASIS[f.basis]}</span>
          <span className="text-[15px] leading-[1.55]">{f.text}</span>
        </li>
      ))}
    </Rows>
  </Section>
);
