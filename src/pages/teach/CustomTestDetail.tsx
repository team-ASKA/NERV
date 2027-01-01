/** Teacher view of a conducted custom test: live status toggle, student results, and per-question accuracy. */
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Clock, Play, ShieldAlert, ShieldCheck, Square, Users } from 'lucide-react';
import type { CustomTestStatus, TeacherTestDetail } from '../../../shared/views';
import { api, words } from '../../api/client';
import { useApi } from '../../api/useApi';
import { MathText } from '../../components/MathText';
import { Shell } from '../../components/Shell';
import { Meter, PageTitle, Quiet, Section, Stale, day, pending, tableHead } from '../../components/parts';
import { Pill, RadialRing } from '../../components/visual';
import { Button, useToast } from '../../components/ui';
import { useInstitute } from '../../lib/institute';

export default function CustomTestDetail() {
  const { id = '' } = useParams();
  const { on } = useInstitute();
  const view = useApi<TeacherTestDetail>(on(`/teach/custom-tests/${id}`));
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const toggleStatus = async (status: CustomTestStatus) => {
    setBusy(true);
    try {
      await api.patch(on(`/teach/custom-tests/${id}`), { status });
      toast.success(status === 'live' ? 'Test is now live.' : 'Test closed.');
      void view.reload();
    } catch (err) {
      toast.error(words(err));
    } finally {
      setBusy(false);
    }
  };

  const d = view.data;
  const t = d?.test;

  return (
    <Shell width="wide" title={t?.title ?? 'Test results'}>
      <PageTitle
        back={{ to: on('/teach/tests'), label: 'Tests' }}
        note={t && `${t.questionCount} questions · ${t.minutes} min${t.wrong ? ` · -${t.wrong} negative` : ''}${t.batchName ? ` · ${t.batchName}` : ''}`}
        actions={
          t && (
            <div className="flex items-center gap-2">
              {t.status === 'live' ? <Pill tone="emerald">Live</Pill> : t.status === 'draft' ? <Pill tone="amber">Draft</Pill> : <Pill tone="slate">Closed</Pill>}
              {t.status !== 'live' ? (
                <Button size="sm" leftIcon={<Play size={13} />} loading={busy} onClick={() => void toggleStatus('live')}>Go live</Button>
              ) : (
                <Button size="sm" variant="secondary" leftIcon={<Square size={12} />} loading={busy} onClick={() => void toggleStatus('closed')}>Close test</Button>
              )}
            </div>
          )
        }
      >
        {t?.title ?? 'Custom test'}
      </PageTitle>

      {pending(view) ?? (
        <>
          {/* Visual KPI summary */}
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="flex items-center justify-between rounded-[15px] border border-border bg-surface p-4 shadow-[var(--lift)]">
              <div>
                <span className="block text-[12px] text-calm">Average</span>
                <span className="tnum mt-1 block font-montserrat text-[24px] font-bold text-white">{t!.avgPercent === null ? '—' : `${t!.avgPercent}%`}</span>
              </div>
              <RadialRing value={t!.avgPercent ?? 0} max={100} size={48} stroke={5} tone="blue" center={t!.avgPercent === null ? '—' : `${t!.avgPercent}%`} />
            </div>
            <div className="rounded-[15px] border border-border bg-surface p-4 shadow-[var(--lift)]">
              <span className="flex items-center gap-1.5 text-[12px] text-calm"><Users size={13} /> Submitted</span>
              <span className="tnum mt-1 block font-montserrat text-[24px] font-bold text-white">{t!.submitted}<span className="text-[14px] font-normal text-calm">/{t!.attempts}</span></span>
            </div>
            <div className="rounded-[15px] border border-border bg-surface p-4 shadow-[var(--lift)]">
              <span className="flex items-center gap-1.5 text-[12px] text-calm"><Clock size={13} /> Duration</span>
              <span className="tnum mt-1 block font-montserrat text-[24px] font-bold text-white">{t!.minutes}m</span>
            </div>
            <div className="rounded-[15px] border border-border bg-surface p-4 shadow-[var(--lift)]">
              <span className="block text-[12px] text-calm">Questions</span>
              <span className="tnum mt-1 block font-montserrat text-[24px] font-bold text-white">{t!.questionCount}</span>
            </div>
          </div>

          <Section title="Student results">
            {d!.attempts.length ? (
              <div className="overflow-x-auto rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]">
                <table className="w-full min-w-[420px] text-[14px]">
                  <thead>
                    <tr className={tableHead}>
                      <th className="py-2 pr-3 text-left font-normal">Rank</th>
                      <th className="py-2 pr-4 text-left font-normal">Student</th>
                      <th className="py-2 pr-4 text-left font-normal">Status</th>
                      <th className="py-2 pr-4 text-right font-normal">Score</th>
                      <th className="py-2 pr-4 text-right font-normal">R / W / B</th>
                      <th className="py-2 pr-4 text-left font-normal">Fair play</th>
                      <th className="py-2 text-right font-normal">Percent</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d!.attempts.map((a) => {
                      const fp = a.fairPlay;
                      const flags = (fp?.tabSwitches ?? 0) + (fp?.fullscreenExits ?? 0);
                      return (
                        <tr key={a.id} className="border-b border-white/[0.07]">
                          <td className="tnum py-3 pr-3 font-semibold text-calm">
                            {a.rank ? `#${a.rank}` : '—'}
                          </td>
                          <th scope="row" className="py-3 pr-4 text-left font-medium text-white">
                            {a.memberId ? <Link to={on(`/teach/students/${a.memberId}`)} className="hover:underline">{a.name}</Link> : a.name}
                          </th>
                          <td className="py-3 pr-4">
                            {a.finishedAt ? <Pill tone="emerald">Submitted {day(a.finishedAt)}</Pill> : <Pill tone="amber">In progress</Pill>}
                          </td>
                          <td className="tnum py-3 pr-4 text-right text-white">{a.score === null ? '—' : `${a.score}/${t!.questionCount}`}</td>
                          <td className="tnum py-3 pr-4 text-right text-calm">
                            {a.finishedAt ? `${a.rightCount} / ${a.wrongCount} / ${a.blankCount}` : '—'}
                          </td>
                          <td className="py-3 pr-4">
                            {fp ? (
                              <Pill tone={flags >= 3 ? 'amber' : 'emerald'} icon={flags >= 3 ? ShieldAlert : ShieldCheck}>
                                {flags === 0 ? 'Clean' : `${fp.tabSwitches} switch${fp.tabSwitches === 1 ? '' : 'es'}`}
                              </Pill>
                            ) : (
                              <span className="text-[12px] text-calm-faint">—</span>
                            )}
                          </td>
                          <td className="tnum py-3 text-right font-semibold text-white">
                            {a.percent === null ? '—' : `${a.percent}%`}
                            {a.percentile != null && <span className="ml-1 text-[11.5px] font-normal text-calm">({a.percentile}%ile)</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <Quiet>No student has started this test yet.</Quiet>
            )}
          </Section>

          <Section title="Question breakdown">
            <ul className="space-y-2.5">
              {d!.questionStats.map((q, idx) => (
                <li key={q.id} className="rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="tnum text-[12.5px] font-semibold text-calm">Q{idx + 1} · {q.subject}</span>
                    <span className="tnum text-[12.5px] text-calm">
                      {q.rightCount} right · {q.wrongCount} wrong · {q.blankCount} blank
                    </span>
                  </div>
                  <p className="mt-1.5 whitespace-pre-line text-[14.5px] font-medium text-white"><MathText text={q.text} /></p>
                  {q.accuracy !== null && <Meter percent={q.accuracy} label={`Q${idx + 1} accuracy`} className="mt-2.5" />}
                </li>
              ))}
            </ul>
          </Section>
        </>
      )}
      <Stale problem={d ? view.problem : null} />
    </Shell>
  );
}
