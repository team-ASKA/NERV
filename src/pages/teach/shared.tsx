/** Pieces the teacher's pages share. */
import type { AttentionReason, BatchList, BatchView, DeliverySummary, TeachOverview } from '../../../shared/views';
import { SIGNS } from '../../../shared/mood';
import { COURSES } from '../../../shared/syllabus';
import { useApi } from '../../api/useApi';
import { useInstitute } from '../../lib/institute';
import { Select, type SelectProps } from '../../components/ui';
import { plural } from '../../components/parts';
import { TONE, type Tone } from '../../components/visual';
import { cn } from '../../lib/cn';
import { useSession } from '../../session/SessionContext';

export function attention(reason: AttentionReason, days = 0): string {
  switch (reason) {
    case 'approve': return 'Asked to join';
    case 'guardian': return 'Under 18: confirm the guardian’s form';
    case 'unsafe': return 'Gave an unsafe answer, not put right yet';
    case 'fair_play': return 'Fair play: an interview is worth a question';
    case 'not_started': return `Has not started, ${plural(days, 'day')} in`;
    case 'quiet': return `Nothing for ${plural(days, 'day')}`;
    case 'low': return 'Finding it hard: a low average over several interviews';
  }
}

export const ATTENTION_META: Record<AttentionReason, { short: string; tone: Tone }> = {
  approve: { short: 'Approve', tone: 'blue' },
  guardian: { short: 'Guardian', tone: 'violet' },
  unsafe: { short: 'Unsafe', tone: 'rose' },
  fair_play: { short: 'Fair play', tone: 'amber' },
  not_started: { short: 'Not started', tone: 'slate' },
  quiet: { short: 'Quiet', tone: 'amber' },
  low: { short: 'Low avg', tone: 'rose' },
};

/** Compact delivery & composure card shared by Overview and Student detail. */
export function DeliveryBreakdown({ delivery, showMeters = false }: { delivery: DeliverySummary; showMeters?: boolean }) {
  const { counts, total } = delivery;
  const groups = [
    { key: 'confident', label: 'Confident / keen', count: counts.keen + counts.sure, tone: 'emerald' as Tone },
    { key: 'steady', label: 'Steady', count: counts.even, tone: 'slate' as Tone },
    { key: 'unsure', label: 'Unsure', count: counts.unsure, tone: 'amber' as Tone },
    { key: 'strained', label: 'Tense / flat', count: counts.tense + counts.flat, tone: 'rose' as Tone },
  ];
  const pct = (n: number) => Math.round((n / Math.max(1, total)) * 100);
  const meters = [
    { label: 'Energy', value: delivery.energy },
    { label: 'Sureness', value: delivery.sureness },
    { label: 'Calm', value: delivery.calm },
  ];
  return (
    <div className="space-y-4">
      <div>
        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]" role="img" aria-label={`Delivery split across ${total} answers`}>
          {groups.map((g) => g.count > 0 && (
            <div key={g.key} className={cn('h-full transition-[width] duration-300', TONE[g.tone].bar)} style={{ width: `${(g.count / total) * 100}%` }} title={`${g.label}: ${pct(g.count)}%`} />
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-[13px]">
          {groups.map((g) => (
            <div key={g.key} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-primary/40 px-3 py-1.5">
              <span className="flex min-w-0 items-center gap-2">
                <span className={cn('h-2 w-2 shrink-0 rounded-full', TONE[g.tone].bar)} aria-hidden />
                <span className="truncate text-calm">{g.label}</span>
              </span>
              <span className="tnum shrink-0 font-semibold text-white">{pct(g.count)}%</span>
            </div>
          ))}
        </div>
      </div>

      {showMeters && (
        <div className="space-y-2.5 border-t border-border pt-3">
          {meters.map((m) => {
            const pos = Math.max(5, Math.min(95, Math.round(((m.value + 1) / 2) * 100)));
            const word = m.value >= 0.2 ? 'High' : m.value <= -0.2 ? 'Low' : 'Steady';
            return (
              <div key={m.label} className="flex items-center gap-3 text-[12.5px]">
                <span className="w-20 shrink-0 text-calm">{m.label}</span>
                <div className="relative h-1.5 flex-1 rounded-full bg-white/10">
                  <span className="absolute left-1/2 top-0 h-full w-px bg-white/25" aria-hidden />
                  <span
                    className="absolute top-0 h-full rounded-full bg-accent"
                    style={m.value >= 0 ? { left: '50%', width: `${Math.max(4, pos - 50)}%` } : { left: `${pos}%`, width: `${Math.max(4, 50 - pos)}%` }}
                  />
                </div>
                <span className="w-12 shrink-0 text-right font-medium text-white">{word}</span>
              </div>
            );
          })}
        </div>
      )}

      {delivery.topSigns.length > 0 && (
        <div className="border-t border-border pt-3">
          <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-calm-faint">Most noticed cues</p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {delivery.topSigns.map((s) => (
              <li key={s.sign} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-primary/50 px-2.5 py-1 text-[12.5px] text-calm">
                <span className="text-white">{SIGNS[s.sign]}</span>
                <span className="tnum text-[11.5px] text-calm-faint">{s.count}×</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** For messages to students. An administrator looking in belongs to none, so it is looked up. */
export function useInstituteName(): string {
  const { me } = useSession();
  const { on } = useInstitute();
  const looked = useApi<TeachOverview>(me?.institute ? null : on('/teach/overview'));
  return me?.institute?.name ?? looked.data?.institute.name ?? 'your institute';
}

export const useBatches = () => useApi<BatchList>(useInstitute().on('/teach/batches'));

export function BatchSelect({ batches, none, ...props }: { batches: BatchView[] | undefined; none?: string } & Omit<SelectProps, 'children'>) {
  return (
    <Select {...props}>
      {none !== undefined && <option value="">{none}</option>}
      {(batches ?? []).filter((b) => !b.archived || b.id === props.value).map((b) => <option key={b.id} value={b.id}>{b.name}{b.ended ? ' (ended)' : ''}</option>)}
    </Select>
  );
}

export function CourseSelect({ none, ...props }: { none?: string } & Omit<SelectProps, 'children'>) {
  return (
    <Select {...props}>
      {none !== undefined && <option value="">{none}</option>}
      {COURSES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
    </Select>
  );
}

/** Topics grouped by round, for any "which topic" question. */
export { TopicSelect } from './TopicSelect';
