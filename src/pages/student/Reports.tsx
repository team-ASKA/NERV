/** Reports list: clean visual cards with format icon tiles, pills, and mini score bars. */
import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Compass, Mic, RotateCcw, Users } from 'lucide-react';
import type { InterviewList } from '../../../shared/views';
import type { SessionKind } from '../../../shared/learning';
import { api, words } from '../../api/client';
import { useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { LinkButton, PageTitle, Score, Stage, Wrong, day, kindOf, pending, plural } from '../../components/parts';
import { BannerArt, IconTile, Pill, SegmentedBar, type Tone } from '../../components/visual';
import { Button } from '../../components/ui';

const KIND_ICON: Record<SessionKind, { icon: typeof Mic; tone: Tone }> = {
  drill: { icon: Mic, tone: 'emerald' },
  round: { icon: Compass, tone: 'blue' },
  mock: { icon: Mic, tone: 'violet' },
  panel: { icon: Users, tone: 'amber' },
  retake: { icon: RotateCcw, tone: 'cyan' },
};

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
          <ul className="settle settle-1 mt-6 space-y-2.5">
            {items.map((r) => {
              const meta = KIND_ICON[r.kind ?? 'mock'];
              const barTone: Tone = r.percent === null ? 'slate' : r.percent >= 70 ? 'emerald' : r.percent >= 50 ? 'blue' : 'amber';
              return (
                <li key={r.id}>
                  <Link
                    to={r.report === 'in_progress' ? `/interviews/${r.id}` : `/reports/${r.id}`}
                    className="flex items-center gap-3.5 rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)] transition-all hover:border-border-strong"
                  >
                    <IconTile icon={meta.icon} tone={meta.tone} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-[15px] font-semibold text-white">{kindOf(r.kind, r.company)}</span>
                        {r.benchmark && <Pill tone="violet">Progress test</Pill>}
                        {r.comments > 0 && <Pill tone="amber">{plural(r.comments, 'comment')}</Pill>}
                      </span>
                      <span className="mt-0.5 block text-[13px] text-calm">{[day(r.date), r.week && `week ${r.week}`, r.answered > 0 && plural(r.answered, 'answer')].filter(Boolean).join(' · ')}</span>
                    </span>
                    {r.report === 'in_progress' ? (
                      <Pill tone="amber">Carry on</Pill>
                    ) : (
                      <div className="flex items-center gap-3">
                        {r.percent !== null && (
                          <div className="hidden w-24 sm:block">
                            <SegmentedBar value={r.percent} max={100} segments={8} tone={barTone} label={kindOf(r.kind, r.company)} />
                          </div>
                        )}
                        <Score of={r} className="text-[16px]" />
                      </div>
                    )}
                    <ArrowRight size={15} className="hidden shrink-0 text-calm-faint sm:block" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
          {list.data!.next && <Button className="mt-5" variant="secondary" loading={busy} onClick={() => void more()}>Show older</Button>}
          <Wrong className="mt-3">{problem}</Wrong>
        </>
      ) : (
        <Stage className="mt-6 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-[18px] font-semibold text-white">No interviews yet</h2>
            <p className="mt-1.5 max-w-[46ch] text-[14px] leading-[1.55] text-calm">After each one you get a score, a reason for every mark, and a better answer to learn from.</p>
            <LinkButton to="/dashboard" className="mt-4">Go to your next interview</LinkButton>
          </div>
          <BannerArt kind="reports" className="h-[68px] w-[96px] shrink-0" />
        </Stage>
      ))}
    </Shell>
  );
}
