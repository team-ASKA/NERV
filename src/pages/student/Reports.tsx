import { useState } from 'react';
import { Link } from 'react-router';
import type { InterviewList } from '../../../shared/views';
import { api, words } from '../../api/client';
import { useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { LinkButton, PageTitle, Rows, Score, Stage, Wrong, day, kindOf, pending, plural } from '../../components/parts';
import { Button } from '../../components/ui';

export default function Reports() {
  const list = useApi<InterviewList>('/interviews');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const items = list.data?.items ?? [];
  const more = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const next = await api.get<InterviewList>(`/interviews?before=${encodeURIComponent(list.data!.next!)}`);
      list.set((d) => ({ items: [...d.items, ...next.items], next: next.next }));
    } catch (e) {
      setProblem(words(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell title="Reports">
      <PageTitle note="Every interview you have done, newest first." actions={<><LinkButton size="sm" variant="secondary" to="/asked">Real interviews</LinkButton><LinkButton size="sm" variant="secondary" to="/progress">Your progress</LinkButton></>}>Reports</PageTitle>
      {pending(list) ?? (items.length ? (
        <>
          <Rows className="settle settle-1 mt-6">
            {items.map((r) => (
              <li key={r.id}>
                <Link to={r.report === 'in_progress' ? `/interviews/${r.id}` : `/reports/${r.id}`} className="flex items-center justify-between gap-4 py-4 hover:bg-white/[0.03]">
                  <span className="min-w-0">
                    <span className="block text-[15px] font-medium">{kindOf(r.kind, r.company)}{r.benchmark && ', progress test'}</span>
                    <span className="block text-[13px] text-calm">{[day(r.date), r.week && `week ${r.week}`, r.answered > 0 && plural(r.answered, 'answer'), r.comments > 0 && plural(r.comments, 'comment')].filter(Boolean).join(', ')}</span>
                  </span>
                  {r.report === 'in_progress' ? <span className="text-[14px] text-calm">Carry on</span> : <Score of={r} className="text-[17px]" />}
                </Link>
              </li>
            ))}
          </Rows>
          {list.data!.next && <Button className="mt-5" variant="secondary" loading={busy} onClick={() => void more()}>Show older</Button>}
          <Wrong className="mt-3">{problem}</Wrong>
        </>
      ) : (
        <Stage className="mt-6">
          <h2 className="text-[17px] font-semibold">No interviews yet</h2>
          <p className="mt-2 text-[15px] text-calm">After each one you get a score, a reason for every mark, and a better answer to learn from.</p>
          <LinkButton to="/dashboard" className="mt-5">Go to your next interview</LinkButton>
        </Stage>
      ))}
    </Shell>
  );
}
