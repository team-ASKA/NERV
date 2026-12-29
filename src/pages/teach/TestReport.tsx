/** One written test of one student, as they see it themselves. */
import { useParams } from 'react-router';
import type { TeachCetAttempt } from '../../../shared/views';
import { useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { PageTitle, Stale, day, pending } from '../../components/parts';
import { TestResult } from '../../components/TestResult';
import { useInstitute } from '../../lib/institute';

export default function TestReport() {
  const { id = '' } = useParams();
  const { on } = useInstitute();
  const view = useApi<TeachCetAttempt>(on(`/teach/cet/attempts/${id}`));
  const d = view.data;
  return (
    <Shell width="read" title={d ? `${d.student.name}, ${d.attempt.name}` : 'Written test'}>
      <PageTitle back={d ? { to: on(`/teach/students/${d.student.id}`), label: d.student.name } : { to: on('/teach/tests'), label: 'Tests' }} note={d && day(d.attempt.startedAt, { year: true })}>{d?.attempt.name ?? 'Written test'}</PageTitle>
      {pending(view) ?? <TestResult attempt={d!.attempt} own={false} />}
      <Stale problem={d ? view.problem : null} />
    </Shell>
  );
}
