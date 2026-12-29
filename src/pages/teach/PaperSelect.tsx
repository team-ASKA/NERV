import { PAPERS, SUBJECT_NAME, SUBJECT_TEST, SUBJECTS, sizeOf } from '../../../shared/cet/papers';
import { CET_TOPICS } from '../../../shared/cet/topics';
import { Select, type SelectProps } from '../../components/ui';

/** Which written test to set. */
export function PaperSelect(props: Omit<SelectProps, 'children'>) {
  return (
    <Select label="Which" {...props}>
      <optgroup label="Papers against the clock">{PAPERS.map((p) => <option key={p.id} value={p.id}>{p.name} ({sizeOf(p)} questions, {p.minutes} minutes)</option>)}</optgroup>
      <optgroup label={`One subject (${SUBJECT_TEST.questions} questions, ${SUBJECT_TEST.minutes} minutes)`}>{SUBJECTS.map((s) => <option key={s} value={`subject:${s}`}>{SUBJECT_NAME[s]}</option>)}</optgroup>
      {SUBJECTS.map((s) => <optgroup key={s} label={`Ten questions on one topic: ${SUBJECT_NAME[s]}`}>{CET_TOPICS.filter((t) => t.subject === s).map((t) => <option key={t.id} value={`topic:${t.id}`}>{t.name}</option>)}</optgroup>)}
    </Select>
  );
}
