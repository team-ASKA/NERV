import { TOPICS } from '../../../shared/learning';
import { ROUND, sentence } from '../../components/parts';
import { Select, type SelectProps } from '../../components/ui';

export function TopicSelect({ none, ...props }: { none?: string } & Omit<SelectProps, 'children'>) {
  return (
    <Select {...props}>
      {none !== undefined && <option value="">{none}</option>}
      {(['technical', 'core', 'hr'] as const).map((r) => <optgroup key={r} label={ROUND[r]}>{TOPICS.filter((t) => t.round === r).map((t) => <option key={t.id} value={t.id}>{sentence(t.name)}</option>)}</optgroup>)}
    </Select>
  );
}
