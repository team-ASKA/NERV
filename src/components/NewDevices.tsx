/** On every staff page: students who signed in on a new device and wait to be let in. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { MonitorSmartphone } from 'lucide-react';
import type { WaitingDevice } from '../../shared/views';
import { api, words } from '../api/client';
import { useApi } from '../api/useApi';
import { cn } from '../lib/cn';
import { useInstitute } from '../lib/institute';
import { ago } from './parts';
import { Button, useToast } from './ui';

const SHOWN = 3;

export function NewDevices({ className }: { className?: string }) {
  const { on } = useInstitute();
  const toast = useToast();
  const { data, reload } = useApi<{ waiting: WaitingDevice[] }>(on('/teach/devices'));
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    const look = () => document.visibilityState === 'visible' && void reload();
    const t = setInterval(look, 10_000);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', look);
    };
  }, [reload]);
  const waiting = data?.waiting ?? [];
  const decide = async (d: WaitingDevice, action: 'approve' | 'remove') => {
    setBusy(d.id);
    try {
      await api.post(on(`/teach/students/${d.studentId}/devices/${d.id}/${action}`));
      if (action === 'approve') toast.success(`${d.name} can use the new device now.`);
      await reload();
    } catch (e) {
      toast.error(words(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div role="status" className={cn('mx-auto w-full px-4 sm:px-6 print:hidden', className)}>
      {waiting.length > 0 && (
        <div className="mt-4 rounded-[14px] border border-warning/40 bg-warning-muted px-4 py-1">
          <ul className="divide-y divide-white/10">
            {waiting.slice(0, SHOWN).map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <MonitorSmartphone size={20} className="shrink-0 text-warning" aria-hidden />
                <p className="min-w-[200px] flex-1 text-[15px] leading-[1.45]">
                  <Link to={on(`/teach/students/${d.studentId}`)} className="font-semibold underline-offset-4 hover:underline">{d.name}</Link> wants to use a new device.
                  <span className="block text-[14px] text-calm">{d.label}, {ago(d.at).toLowerCase()}{d.batch && `, ${d.batch}`}. The device they used before then stops working.</span>
                </p>
                <span className="flex gap-2">
                  <Button size="sm" loading={busy === d.id} disabled={busy !== null} aria-label={`Allow the new device of ${d.name}`} onClick={() => void decide(d, 'approve')}>Allow</Button>
                  <Button size="sm" variant="secondary" disabled={busy !== null} aria-label={`Refuse the new device of ${d.name}`} onClick={() => void decide(d, 'remove')}>Refuse</Button>
                </span>
              </li>
            ))}
          </ul>
          {waiting.length > SHOWN && <p className="border-t border-white/10 py-2.5 text-[14px] text-calm">And {waiting.length - SHOWN} more under Overview, Needs you.</p>}
        </div>
      )}
    </div>
  );
}
