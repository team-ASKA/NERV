/** Pieces the teacher's pages share. */
import type { AttentionReason, BatchList, BatchView, TeachOverview } from '../../../shared/views';
import { COURSES } from '../../../shared/syllabus';
import { useApi } from '../../api/useApi';
import { useInstitute } from '../../lib/institute';
import { Select, type SelectProps } from '../../components/ui';
import { plural } from '../../components/parts';
import { useSession } from '../../session/SessionContext';

export function attention(reason: AttentionReason, days = 0): string {
  switch (reason) {
    case 'approve': return 'Asked to join';
    case 'device': return 'Signed in on a new device: approve it or not';
    case 'guardian': return 'Under 18: confirm the guardian’s form';
    case 'unsafe': return 'Gave an unsafe answer, not put right yet';
    case 'fair_play': return 'Fair play: an interview is worth a question';
    case 'not_started': return `Has not started, ${plural(days, 'day')} in`;
    case 'quiet': return `Nothing for ${plural(days, 'day')}`;
    case 'low': return 'Finding it hard: a low average over several interviews';
  }
}

/** For messages to students. An administrator looking in belongs to none, so it is looked up. */
export function useInstituteName(): string {
  const { me } = useSession();
  const { on } = useInstitute();
  const looked = useApi<TeachOverview>(me?.institute ? null : on('/teach/overview'));
  return me?.institute?.name ?? looked.data?.institute.name ?? 'your institute';
}

export const useBatches = () => useApi<BatchList>(useInstitute().on('/teach/batches'));

export function BatchSelect({ batches, none, ...props }: { batches: BatchView[] | undefined; none?: string } & Omit<SelectProps, 'children'>) {
  return (
    <Select {...props}>
      {none !== undefined && <option value="">{none}</option>}
      {(batches ?? []).filter((b) => !b.archived || b.id === props.value).map((b) => <option key={b.id} value={b.id}>{b.name}{b.ended ? ' (ended)' : ''}</option>)}
    </Select>
  );
}

export function CourseSelect({ none, ...props }: { none?: string } & Omit<SelectProps, 'children'>) {
  return (
    <Select {...props}>
      {none !== undefined && <option value="">{none}</option>}
      {COURSES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
    </Select>
  );
}

/** Topics grouped by round, for any "which topic" question. */
export { TopicSelect } from './TopicSelect';
