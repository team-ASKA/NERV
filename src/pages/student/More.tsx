/** Everything that does not fit at the bottom of a phone, with clear visual icon cards. */
import { Link } from 'react-router';
import { ArrowRight, BookOpen, FileText, HelpCircle, LineChart, LogOut, MessageCircleQuestion, Settings, UserRound } from 'lucide-react';
import { useSession } from '../../session/SessionContext';
import { Shell } from '../../components/Shell';
import { PageTitle, Section } from '../../components/parts';
import { IconTile, type Tone } from '../../components/visual';
import { Button } from '../../components/ui';

const Card = ({ to, icon, tone, title, detail }: { to: string; icon: typeof BookOpen; tone: Tone; title: string; detail: string }) => (
  <li>
    <Link to={to} className="flex items-center gap-3.5 rounded-[14px] border border-border bg-surface p-3.5 shadow-[var(--lift)] transition-colors hover:border-border-strong">
      <IconTile icon={icon} tone={tone} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-white">{title}</span>
        <span className="block text-[13px] text-calm">{detail}</span>
      </span>
      <ArrowRight size={15} className="shrink-0 text-calm-faint" aria-hidden />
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
          <Card to="/course" icon={BookOpen} tone="blue" title="Course" detail="The thirteen weeks, with a lesson for every topic" />
          <Card to="/form" icon={UserRound} tone="emerald" title="Your form" detail="What the panel reads about you" />
          <Card to="/asked" icon={MessageCircleQuestion} tone="amber" title="Real interviews" detail="Write down what a company really asked you" />
        </ul>
      </Section>
      <Section title="How you are doing">
        <ul className="space-y-2">
          <Card to="/reports" icon={FileText} tone="violet" title="Reports" detail="Every interview, with a reason for each mark" />
          <Card to="/progress" icon={LineChart} tone="cyan" title="Progress" detail="Your scores over time, and every topic" />
        </ul>
      </Section>
      <Section title="You and this device">
        <ul className="space-y-2">
          <Card to="/help" icon={HelpCircle} tone="pink" title="Help" detail="Test your microphone and camera, and how things work" />
          <Card to="/settings" icon={Settings} tone="slate" title="Settings" detail="Text size, password, devices, your data" />
        </ul>
      </Section>
      <Button className="mt-8" variant="secondary" leftIcon={<LogOut size={16} aria-hidden />} onClick={() => void signOut()}>Sign out</Button>
    </Shell>
  );
}
