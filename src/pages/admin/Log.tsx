import { useSearchParams } from 'react-router';
import type { AdminOverview } from '../../../shared/views';
import { useApi } from '../../api/useApi';
import { LogList } from '../../components/LogList';
import { Shell } from '../../components/Shell';
import { PageTitle } from '../../components/parts';
import { Select } from '../../components/ui';

const KINDS = { '': 'Everything', 'account.': 'Accounts and passwords', 'member.': 'Students joining and leaving', 'staff.': 'Staff', 'device.': 'Devices', 'consent.': 'Consent', 'mark.': 'Changed marks', 'question.': 'Questions', 'lesson.': 'Lessons', 'institute.': 'Institutes' };

export default function Log() {
  const [params, setParams] = useSearchParams();
  const institutes = useApi<AdminOverview>('/admin/overview');
  const institute = params.get('institute') ?? '';
  const kind = params.get('kind') ?? '';
  const put = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const query = new URLSearchParams([...(institute ? [['institute', institute]] : []), ...(kind ? [['action', kind]] : [])]).toString();
  return (
    <Shell width="wide" title="Log">
      <PageTitle note="Who did what, and from where. Nobody can change it.">Log</PageTitle>
      <div className="mb-4 mt-6 flex flex-wrap gap-2">
        <Select aria-label="Institute" value={institute} onChange={(e) => put('institute', e.target.value)}>
          <option value="">Every institute</option>
          {institutes.data?.institutes.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </Select>
        <Select aria-label="Kind" value={kind} onChange={(e) => put('kind', e.target.value)}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
      </div>
      <LogList key={query} path={`/admin/log${query && `?${query}`}`} />
    </Shell>
  );
}
