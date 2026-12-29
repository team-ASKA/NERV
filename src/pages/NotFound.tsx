import { homeOf, useSession } from '../session/SessionContext';
import { LinkButton } from '../components/parts';
import { Door } from './door/Door';

export default function NotFound() {
  const { me } = useSession();
  return (
    <Door title="That page does not exist" note="Check the address, or go back to where you started.">
      <LinkButton to={me ? homeOf(me) : '/login'} size="lg">{me ? 'Go to your first page' : 'Sign in'}</LinkButton>
    </Door>
  );
}
