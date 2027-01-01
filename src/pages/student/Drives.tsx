/** Centralized Maritime Sponsorship Drive Calendar & Student Application Tracker. */
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ExternalLink, Search, X } from 'lucide-react';
import { TRACK_LABELS, type DriveStatus, type DriveTrackStatus } from '../../../shared/drives';
import type { DriveItem, DrivesView } from '../../../shared/views';
import { api, words } from '../../api/client';
import { useApi } from '../../api/useApi';
import { PageTitle, Quiet, day, pending, textLink } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { Select, useToast } from '../../components/ui';
import { CompanyLogo, IconTile, Pill, SegmentedBar, type Tone } from '../../components/visual';
import { cn } from '../../lib/cn';

const STATUS_META: Record<DriveStatus, { label: string; tone: Tone }> = {
  open: { label: 'Open', tone: 'emerald' },
  closing_soon: { label: 'Closing soon', tone: 'rose' },
  upcoming: { label: 'Upcoming', tone: 'blue' },
  check_notice: { label: 'Check portal', tone: 'slate' },
  closed: { label: 'Closed', tone: 'slate' },
};

type Filter = 'all' | 'open' | 'upcoming' | 'tracked';

export default function Drives() {
  const view = useApi<DrivesView>('/drives');
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [trackOverrides, setTrackOverrides] = useState<Record<string, DriveTrackStatus | null>>({});

  const drives = useMemo(() => {
    return (view.data?.drives ?? []).map((d) => {
      if (!(d.key in trackOverrides)) return d;
      const ov = trackOverrides[d.key];
      return {
        ...d,
        track: ov ? { status: ov, notes: d.track?.notes ?? '', updatedAt: new Date().toISOString() } : null,
      };
    });
  }, [view.data?.drives, trackOverrides]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return drives.filter((d) => {
      if (filter === 'open' && d.status !== 'open' && d.status !== 'closing_soon') return false;
      if (filter === 'upcoming' && d.status !== 'upcoming' && d.status !== 'check_notice') return false;
      if (filter === 'tracked' && !d.track) return false;
      if (q && !`${d.companyName} ${d.title} ${d.programme} ${d.eligibility}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [drives, filter, search]);

  const stats = useMemo(() => {
    const open = drives.filter((d) => d.status === 'open' || d.status === 'closing_soon').length;
    const tracked = drives.filter((d) => d.track !== null).length;
    const applied = drives.filter((d) => d.track && ['applied', 'test_done', 'interview_scheduled', 'selected'].includes(d.track.status)).length;
    const selected = drives.filter((d) => d.track?.status === 'selected').length;
    return { open, tracked, applied, selected };
  }, [drives]);

  const updateTrack = async (d: DriveItem, next: DriveTrackStatus | '') => {
    const val = next || null;
    setBusyKey(d.key);
    setTrackOverrides((prev) => ({ ...prev, [d.key]: val }));
    try {
      await api.put('/drives/track', { driveKey: d.key, status: val, notes: d.track?.notes ?? '' });
      toast.success(val ? `${d.companyName}: ${TRACK_LABELS[val]}.` : `Removed ${d.companyName} from your tracker.`);
    } catch (err) {
      toast.error(words(err));
      void view.reload();
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <Shell title="Sponsorship drives">
      <PageTitle
        back={{ to: '/interviews', label: 'Interviews' }}
        note="Active shipping company intakes, eligibility, and your personal application tracker. Confirm final cut-off dates on each company’s official website."
      >
        Sponsorship drives
      </PageTitle>

      {pending(view) ?? (
        <>
          {/* Compact tracker bar — matches the allowance strip on Interviews */}
          <div className="settle settle-1 mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-border bg-surface px-4 py-3 shadow-[var(--lift)]">
            <div className="flex items-center gap-3">
              <IconTile art="drives" size="sm" />
              <p className="tnum text-[13px] font-medium text-white">
                {stats.open} open now
                <span className="font-normal text-calm">
                  {' '}· {stats.tracked} tracked
                  {stats.applied > 0 ? ` · ${stats.applied} applied` : ''}
                  {stats.selected > 0 ? ` · ${stats.selected} selected` : ''}
                </span>
              </p>
            </div>
            <div className="w-32">
              <SegmentedBar
                value={stats.tracked}
                max={Math.max(5, Math.min(8, drives.length))}
                segments={6}
                tone="violet"
                label="Tracked drives"
              />
            </div>
          </div>

          {/* Search & filter row */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {([
                { id: 'all', label: `All (${drives.length})` },
                { id: 'open', label: `Open (${stats.open})` },
                { id: 'upcoming', label: 'Upcoming' },
                { id: 'tracked', label: `My tracker (${stats.tracked})` },
              ] as const).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    'tnum rounded-lg border px-3 py-1.5 text-[12.5px] font-medium transition-colors',
                    filter === f.id ? 'border-border bg-primary text-white shadow-sm' : 'border-transparent text-calm hover:bg-surface hover:text-white',
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:max-w-xs">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-calm-faint" aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company or DNS/GME..."
                aria-label="Search sponsorship drives"
                className="w-full rounded-[11px] border border-border bg-input-bg py-2 pl-9 pr-8 text-[13.5px] text-white placeholder:text-calm-faint focus:border-accent focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear drive search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-calm-faint hover:text-white"
                >
                  <X size={14} aria-hidden />
                </button>
              )}
            </div>
          </div>

          {/* Drive Cards — mirrors CompanyRoom / Papers cards */}
          {shown.length ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {shown.map((d) => {
                const sm = STATUS_META[d.status];
                const dateLine = d.closesOn || d.examOn
                  ? [
                      d.opensOn && `Opens ${day(d.opensOn)}`,
                      d.closesOn && `Closes ${day(d.closesOn)}`,
                      d.examOn && `Exam ${day(d.examOn)}`,
                    ].filter(Boolean).join(' · ')
                  : d.cycle;
                return (
                  <article
                    key={d.key}
                    className={cn(
                      'flex flex-col rounded-[14px] border bg-surface p-4 shadow-[var(--lift)] transition-colors hover:border-border-strong',
                      d.source === 'institute' ? 'border-accent/50' : 'border-border',
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      {d.roomId ? (
                        <CompanyLogo id={d.roomId} name={d.companyName} short={d.companyName} size="md" />
                      ) : (
                        <IconTile art="drives" size="md" />
                      )}
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {d.source === 'institute' && <Pill tone="violet">Institute</Pill>}
                        <Pill tone={sm.tone}>{sm.label}</Pill>
                      </div>
                    </div>

                    <h2 className="mt-3 text-[15.5px] font-semibold leading-snug text-white">{d.title}</h2>
                    <p className="mt-0.5 text-[12.5px] text-calm">{d.programme} · {d.intake}</p>
                    <p className="mt-2.5 text-[13px] leading-[1.5] text-white/90">{dateLine}</p>
                    {d.eligibility && <p className="mt-1 text-[12.5px] leading-[1.5] text-calm">{d.eligibility}</p>}

                    {(d.stages.length > 0 || d.note) && (
                      <details className="mt-2">
                        <summary className={cn(textLink, 'w-fit cursor-pointer list-none !text-[12.5px] !font-normal text-calm hover:text-white')}>
                          Selection stages &amp; notes
                        </summary>
                        <div className="mt-1.5 space-y-1 text-[12.5px] leading-[1.5] text-calm">
                          {d.stages.length > 0 && <p>{d.stages.join(' → ')}</p>}
                          {d.note && <p className="text-calm-faint">{d.note}</p>}
                        </div>
                      </details>
                    )}

                    <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5 border-t border-border pt-3.5">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
                        {d.applyUrl && (
                          <a
                            href={d.applyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-white underline underline-offset-4 hover:text-accent"
                          >
                            Official site <ExternalLink size={12} aria-hidden />
                          </a>
                        )}
                        {d.roomId && (
                          <Link to={`/rooms/${d.roomId}`} className="font-medium text-calm hover:text-white">
                            Room
                          </Link>
                        )}
                        {d.hasPsychometric && (
                          <Link to="/test/psychometric" className="font-medium text-calm hover:text-white">
                            16PF
                          </Link>
                        )}
                        {d.hasEssay && (
                          <Link to={`/test/essay${d.roomId ? `?company=${d.roomId}` : ''}`} className="font-medium text-calm hover:text-white">
                            Essay
                          </Link>
                        )}
                      </div>

                      <Select
                        disabled={busyKey === d.key}
                        value={d.track?.status ?? ''}
                        onChange={(e) => void updateTrack(d, e.target.value as DriveTrackStatus | '')}
                        className="!h-8 w-[148px] !py-1 text-[12.5px]"
                        aria-label={`Application status for ${d.title}`}
                      >
                        <option value="">Not tracking</option>
                        {(Object.keys(TRACK_LABELS) as DriveTrackStatus[]).map((k) => (
                          <option key={k} value={k}>{TRACK_LABELS[k]}</option>
                        ))}
                      </Select>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <Quiet className="mt-6">No sponsorship drives match your filter.</Quiet>
          )}

          <p className="mt-6 max-w-[64ch] text-[13px] leading-[1.55] text-calm-faint">
            Recurring cycles are compiled from open maritime recruitment schedules. No company charges a fee for sponsorship; always confirm dates on the official portal or through your institute.
          </p>
        </>
      )}
    </Shell>
  );
}
