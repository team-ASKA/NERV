/** Everything that does not fit at the bottom of a phone. */
import { useSession } from '../../session/SessionContext';
import { Shell } from '../../components/Shell';
import { Go, PageTitle, Rows, Section } from '../../components/parts';
import { Button } from '../../components/ui';

export default function More() {
  const { signOut } = useSession();
  return (
    <Shell title="More">
      <PageTitle>More</PageTitle>
      <Section className="mt-6" title="Learn">
        <Rows>
          <Go to="/course" title="Course" detail="The thirteen weeks, with a lesson for every topic" />
          <Go to="/form" title="Your form" detail="What the panel reads about you" />
          <Go to="/asked" title="Real interviews" detail="Write down what a company really asked you" />
        </Rows>
      </Section>
      <Section title="How you are doing">
        <Rows>
          <Go to="/reports" title="Reports" detail="Every interview, with a reason for each mark" />
          <Go to="/progress" title="Progress" detail="Your scores over time, and every topic" />
        </Rows>
      </Section>
      <Section title="You and this device">
        <Rows>
          <Go to="/help" title="Help" detail="Test your microphone and camera, and how things work" />
          <Go to="/settings" title="Settings" detail="Text size, password, devices, your data" />
        </Rows>
      </Section>
      <Button className="mt-8" variant="secondary" onClick={() => void signOut()}>Sign out</Button>
    </Shell>
  );
}
