import { useState } from 'react';
import { Link } from 'react-router';
import type { LogPage } from '../../shared/views';
import { api, words } from '../api/client';
import { useApi } from '../api/useApi';
import { logWords } from './logWords';
import { Quiet, Wrong, moment, pending } from './parts';
import { Button } from './ui';

/** Who did what, newest first. `path` may already carry a question mark. */
export function LogList({ path, student }: { path: string; student?: (id: string) => string }) {
  const log = useApi<LogPage>(path);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const more = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const next = await api.get<LogPage>(`${path}${path.includes('?') ? '&' : '?'}before=${encodeURIComponent(log.data!.next!)}`);
      log.set((d) => ({ items: [...d.items, ...next.items], next: next.next }));
    } catch (e) {
      setProblem(words(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {pending(log) ?? (log.data!.items.length ? (
        <ol className="divide-y divide-white/[0.07] border-y border-white/10 text-[14px]">
          {log.data!.items.map((l) => (
            <li key={l.id} className="flex flex-wrap gap-x-4 gap-y-0.5 py-2.5">
              <time className="tnum w-36 shrink-0 text-calm-faint" dateTime={l.at}>{moment(l.at)}</time>
              <span className="min-w-0 flex-1 basis-64">
                <span className="font-medium">{l.by || 'NERV'}</span>{' '}
                <span className="text-white/85">{logWords(l)}</span>
                {l.studentId && student && <> <Link to={student(l.studentId)} className="text-calm underline underline-offset-4 hover:text-white">Open</Link></>}
              </span>
              {(l.institute || l.ip) && <span className="text-calm-faint">{[l.institute, l.ip].filter(Boolean).join(', ')}</span>}
            </li>
          ))}
        </ol>
      ) : <Quiet>Nothing yet.</Quiet>)}
      {log.data?.next && <Button variant="secondary" size="sm" className="mt-4" loading={busy} onClick={() => void more()}>Show older</Button>}
      <Wrong className="mt-2">{problem}</Wrong>
    </>
  );
}
