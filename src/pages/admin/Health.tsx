/** Is it working, how long do students wait, and what has gone wrong. */
import { useState } from 'react';
import type { Finding, HealthView } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { LineChart } from '../../components/charts';
import { Shell } from '../../components/Shell';
import { Figures, PageTitle, Quiet, Rows, Section, Stale, Wrong, ago, day, moment, pending, plural } from '../../components/parts';
import { Button } from '../../components/ui';
import { cn } from '../../lib/cn';

const JOB: Record<string, string> = { report: 'Report', lesson: 'Lesson draft', clips: 'Recording questions' };
const EVENT: Record<string, string> = { backup: 'Backup', restore: 'Restore test', tidy: 'Nightly tidying', content: 'Content update', alert: 'Email to administrators' };
const seconds = (ms: number | null | undefined) => (ms === null || ms === undefined ? 'n/a' : `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 0)} s`);
const size = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`);

export default function Health() {
  const answer = useApi<HealthView>('/admin/health');
  const h = answer.data;
  const go = useAction();
  const act = (work: () => Promise<unknown>) => void go.run(async () => {
    await work();
    await answer.reload();
  });
  const check = useAction();
  const [found, setFound] = useState<Finding[] | null>(null);
  const waiting = h?.queue.filter((q) => q.status !== 'failed').reduce((n, q) => n + q.count, 0) ?? 0;
  const days = h ? [...h.voice.days].reverse() : [];
  const latest = h?.voice.days[0];
  return (
    <Shell width="wide" title="Health">
      <PageTitle note={h && `Running since ${moment(h.server.startedAt)}.`} actions={<Button variant="secondary" loading={answer.loading} onClick={() => void answer.reload()}>Look again</Button>}>Health</PageTitle>
      <Wrong className="mt-3">{go.problem}</Wrong>
      {pending(answer) ?? (
        <>
          <ul className="settle settle-1 mt-6 flex flex-wrap gap-x-8 gap-y-2 text-[14px]">
            {([['AI model', h!.services.model, 'No key is set, so interviews cannot run.'], ['Speech', h!.services.speech, 'No key is set, so the interviewer has no voice.'], ['Email', h!.services.email, 'Not set up. Password links are made by staff instead.'], ['Database', true, '']] as const).map(([name, ok, why]) => (
              <li key={name} className="flex items-center gap-2" title={ok ? undefined : why}>
                <span aria-hidden className={cn('h-2 w-2 rounded-full', ok ? 'bg-success' : name === 'Email' ? 'bg-calm-faint' : 'bg-danger')} />
                {name} <span className="text-calm">{ok ? 'ready' : 'off'}</span>
              </li>
            ))}
          </ul>
          <Figures className="mt-6" items={[
            { label: 'Interviews right now', value: h!.interviewsNow },
            { label: 'Work waiting', value: waiting, note: waiting ? `oldest ${ago(h!.queue.filter((q) => q.status !== 'failed').map((q) => q.oldest).filter(Boolean).sort()[0]).toLowerCase()}` : 'All caught up' },
            { label: 'Failed', value: h!.failedJobs.length },
            { label: 'Database', value: size(h!.database.bytes), note: `${size(h!.database.clipBytes)} of it recorded questions` },
            { label: 'Memory', value: `${h!.server.memoryMb} MB`, note: `Node ${h!.server.node.replace('v', '')}` },
          ]} />

          <Section
            title="Ready for a class?"
            note="Uses every service once, the way an interview does, and says what is not right. Takes a few seconds."
            action={<Button variant="secondary" size="sm" loading={check.busy} onClick={() => void check.run(async () => setFound((await api.post<{ findings: Finding[] }>('/admin/check')).findings))}>{found ? 'Check again' : 'Check now'}</Button>}
          >
            <Wrong className="mt-2">{check.problem}</Wrong>
            {found && (
              <Rows>
                {found.map((f) => (
                  <li key={f.name} className="grid gap-x-6 gap-y-0.5 py-3 text-[14px] sm:grid-cols-[13rem_minmax(0,1fr)]">
                    <span className="flex items-center gap-2 font-medium">
                      <span aria-hidden className={cn('h-2 w-2 shrink-0 rounded-full', f.state === 'ok' ? 'bg-success' : f.state === 'look' ? 'bg-warning' : 'bg-danger')} />
                      {f.name}
                      <span className="sr-only">{f.state === 'ok' ? 'ready' : f.state === 'look' ? 'worth a look' : 'needs fixing'}</span>
                    </span>
                    <span className={cn('break-words', f.state === 'fix' ? 'text-danger' : 'text-calm')}>{f.detail}</span>
                  </li>
                ))}
              </Rows>
            )}
          </Section>

          <Section title="How long students wait for the interviewer" note="From the student’s last word to the interviewer’s first, measured in the student’s own browser. Half of all answers were quicker than the line.">
            {days.length ? (
              <>
                <LineChart className="mt-4" name="Usual wait" points={days.map((d) => ({ key: d.day, label: day(d.day), value: (d.p50 ?? 0) / 1000, note: `19 in 20 within ${seconds(d.p95)}, ${plural(d.turns, 'answer')}` }))} format={(v) => `${v.toFixed(v < 10 ? 1 : 0)} s`} />
                <p className="mt-4 max-w-[70ch] text-[14px] leading-[1.6] text-calm">
                  Over seven days a usual answer spent {seconds(h!.voice.steps.silence)} making sure the student had finished, {seconds(h!.voice.steps.hear)} finishing the transcript, {seconds(h!.voice.steps.think)} for the AI to start its reply and {seconds(h!.voice.steps.speak)} for the voice to start. {latest && `On the last day, 19 in 20 waits were under ${seconds(latest.p95)}.`}
                </p>
              </>
            ) : <Quiet className="mt-2">No spoken answers in the last seven days.</Quiet>}
          </Section>

          <Section title="Work that failed" note="Each was tried several times. Trying again is safe.">
            {h!.failedJobs.length ? (
              <Rows>
                {h!.failedJobs.map((j) => (
                  <li key={j.id} className="flex items-start justify-between gap-4 py-3.5 text-[14px]">
                    <div className="min-w-0"><p className="font-medium">{JOB[j.kind] ?? j.kind}, {plural(j.attempts, 'try', 'tries')}, {moment(j.at)}</p><p className="mt-0.5 break-words text-calm">{j.error}</p><p className="mt-0.5 font-mono text-[12px] text-calm-faint">{j.key}</p></div>
                    <Button size="sm" variant="secondary" disabled={go.busy} onClick={() => act(() => api.post(`/admin/jobs/${j.id}/retry`))}>Try again</Button>
                  </li>
                ))}
              </Rows>
            ) : <Quiet>Nothing.</Quiet>}
          </Section>

          <Section title="Errors" note="Things that went wrong inside the server, the same ones counted together. Clear one when it is fixed.">
            {h!.errors.length ? (
              <Rows>
                {h!.errors.map((e) => (
                  <li key={e.id} className="flex items-start justify-between gap-4 py-3.5 text-[14px]">
                    <div className="min-w-0"><p className="break-words font-medium">{e.message}</p><p className="mt-0.5 text-calm">{e.place}, {plural(e.count, 'time')}, last {moment(e.lastAt)}</p>{e.requestId && <p className="mt-0.5 font-mono text-[12px] text-calm-faint">Request {e.requestId}</p>}</div>
                    <Button size="sm" variant="ghost" disabled={go.busy} onClick={() => act(() => api.delete(`/admin/errors/${e.id}`))}>Clear</Button>
                  </li>
                ))}
              </Rows>
            ) : <Quiet>None.</Quiet>}
          </Section>

          <Section title="Backups and nightly work">
            {h!.scheduled.length ? (
              <Rows>
                {h!.scheduled.map((s) => (
                  <li key={s.kind} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3 text-[14px]">
                    <span className="font-medium">{EVENT[s.kind] ?? s.kind} <span className={cn('font-normal', s.ok ? 'text-calm' : 'text-danger')}>{s.ok ? 'worked' : 'failed'}</span></span>
                    <span className="text-calm">{moment(s.at)}{s.detail && !(s.kind === 'alert' && s.ok) && `, ${s.detail}`}</span>
                  </li>
                ))}
              </Rows>
            ) : <Quiet>Nothing has run yet. A backup shows here after its first night.</Quiet>}
          </Section>
        </>
      )}
      <Stale problem={h ? answer.problem : null} />
    </Shell>
  );
}
