/** Everything that does not fit at the bottom of a phone, with sculpted NERV visual cards. */
import { Link } from 'react-router';
import { ArrowRight, Brain, Calendar, LogOut, PenLine, Settings, type LucideIcon } from 'lucide-react';
import { useSession } from '../../session/SessionContext';
import { Shell } from '../../components/Shell';
import { PageTitle, Section } from '../../components/parts';
import { IconTile, type ArtKind, type Tone } from '../../components/visual';
import { Button } from '../../components/ui';

const Card = ({
  to,
  art,
  icon,
  tone,
  title,
  detail,
}: {
  to: string;
  art?: ArtKind;
  icon?: LucideIcon;
  tone?: Tone;
  title: string;
  detail: string;
}) => (
  <li>
    <Link to={to} className="group flex items-center gap-3.5 rounded-[14px] border border-border bg-surface p-3.5 shadow-[var(--lift)] transition-colors hover:border-border-strong">
      <IconTile art={art} icon={icon} tone={tone} size="md" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-white">{title}</span>
        <span className="block text-[13px] text-calm">{detail}</span>
      </span>
      <ArrowRight size={15} className="shrink-0 text-calm-faint transition-transform group-hover:translate-x-0.5 group-hover:text-white" aria-hidden />
    </Link>
  </li>
);

export default function More() {
  const { signOut } = useSession();
  return (
    <Shell title="More">
      <PageTitle>More</PageTitle>
      <Section className="mt-6" title="Learn">
        <ul className="space-y-2">
          <Card to="/course" art="course" title="Course & Library" detail="The thirteen weeks, lessons, chapter notes & DPPs" />
          <Card to="/drives" icon={Calendar} tone="cyan" title="Sponsorship drives" detail="Live shipping intakes, official portals & your tracker" />
          <Card to="/test/psychometric" icon={Brain} tone="violet" title="Psychometric (16PF & SJT)" detail="Personality check, consistency & shipboard scenarios" />
          <Card to="/test/essay" icon={PenLine} tone="emerald" title="300-word essay" detail="Timed sponsorship essays with instant feedback" />
          <Card to="/form" art="form" title="Your form" detail="What the panel reads about you" />
          <Card to="/asked" art="panel" title="Real interviews" detail="Write down what a company really asked you" />
        </ul>
      </Section>
      <Section title="How you are doing">
        <ul className="space-y-2">
          <Card to="/reports" art="reports" title="Reports" detail="Every interview, with a reason for each mark" />
          <Card to="/progress" art="progress" title="Progress" detail="Your scores over time, and every topic" />
        </ul>
      </Section>
      <Section title="You and this device">
        <ul className="space-y-2">
          <Card to="/help" art="round" title="Help" detail="Test your microphone and camera, and how things work" />
          <Card to="/settings" icon={Settings} tone="slate" title="Settings" detail="Text size, password, sign-in, your data" />
        </ul>
      </Section>
      <Button className="mt-8" variant="secondary" leftIcon={<LogOut size={16} aria-hidden />} onClick={() => void signOut()}>Sign out</Button>
    </Shell>
  );
}
