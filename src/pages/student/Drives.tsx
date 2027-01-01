/** Centralized Maritime Sponsorship Drive Calendar & Student Application Tracker. */
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  Brain,
  Building2,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FilePenLine,
  Search,
  Sparkles,
} from 'lucide-react';
import { TRACK_LABELS, type DriveStatus, type DriveTrackStatus } from '../../../shared/drives';
import type { DriveItem, DrivesView } from '../../../shared/views';
import { api, words } from '../../api/client';
import { useApi } from '../../api/useApi';
import { PageTitle, Quiet, day, pending } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { Input, Select, useToast } from '../../components/ui';
import { Pill, type Tone } from '../../components/visual';
import { cn } from '../../lib/cn';

const STATUS_META: Record<DriveStatus, { label: string; tone: Tone }> = {
  open: { label: 'Open / Rolling', tone: 'emerald' },
  closing_soon: { label: 'Closing soon', tone: 'rose' },
  upcoming: { label: 'Upcoming window', tone: 'blue' },
  check_notice: { label: 'Check portal', tone: 'amber' },
  closed: { label: 'Closed', tone: 'slate' },
};

const TRACK_TONE: Record<DriveTrackStatus, Tone> = {
  interested: 'blue',
  applied: 'violet',
  test_done: 'cyan',
  interview_scheduled: 'amber',
  selected: 'emerald',
  not_selected: 'rose',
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
      toast.success(val ? `Marked ${d.companyName}: ${TRACK_LABELS[val]}.` : `Removed ${d.companyName} from your tracker.`);
    } catch (err) {
      toast.error(words(err));
      void view.reload();
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <Shell title="Sponsorship Drives">
      <PageTitle
        back={{ to: '/interviews', label: 'Interviews' }}
        note="Track IMU-CET and major shipping company sponsorship intakes, check eligibility, and jump straight into company rooms or mock tests."
      >
        Sponsorship Drive Calendar
      </PageTitle>

      {pending(view) ?? (
        <>
          {/* Summary KPI strip */}
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-[14px] border border-[rgb(var(--edge-emerald))] bg-surface p-3.5 shadow-[var(--lift)]">
              <span className="block text-[11.5px] text-calm">Open / Active</span>
              <span className="tnum mt-1 block font-montserrat text-[22px] font-bold text-[rgb(var(--hue-emerald))]">{stats.open}</span>
            </div>
            <div className="rounded-[14px] border border-border bg-surface p-3.5 shadow-[var(--lift)]">
              <span className="block text-[11.5px] text-calm">Tracking</span>
              <span className="tnum mt-1 block font-montserrat text-[22px] font-bold text-white">{stats.tracked}</span>
            </div>
            <div className="rounded-[14px] border border-border bg-surface p-3.5 shadow-[var(--lift)]">
              <span className="block text-[11.5px] text-calm">Applied / Active</span>
              <span className="tnum mt-1 block font-montserrat text-[22px] font-bold text-[rgb(var(--hue-violet))]">{stats.applied}</span>
            </div>
            <div className="rounded-[14px] border border-border bg-surface p-3.5 shadow-[var(--lift)]">
              <span className="block text-[11.5px] text-calm">Selected</span>
              <span className="tnum mt-1 block font-montserrat text-[22px] font-bold text-[rgb(var(--hue-emerald))]">{stats.selected}</span>
            </div>
          </div>

          {/* Filters + Search */}
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1.5">
              {([
                { id: 'all', label: `All (${drives.length})` },
                { id: 'open', label: `Open (${stats.open})` },
                { id: 'upcoming', label: 'Upcoming & Notices' },
                { id: 'tracked', label: `My Tracker (${stats.tracked})` },
              ] as const).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    'tnum rounded-full border px-3 py-1 text-[12px] font-medium transition-colors',
                    filter === f.id ? 'border-accent bg-accent text-accent-on' : 'border-border bg-surface text-calm hover:border-border-strong hover:text-white',
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative ml-auto min-w-[200px] flex-1 sm:max-w-[260px]">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-calm" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search company or DNS/GME..." className="pl-8" />
            </div>
          </div>

          {/* Drive Cards */}
          {shown.length ? (
            <div className="mt-4 grid gap-3.5 md:grid-cols-2">
              {shown.map((d) => {
                const sm = STATUS_META[d.status];
                return (
                  <article
                    key={d.key}
                    className={cn(
                      'flex flex-col rounded-[16px] border bg-surface p-4 shadow-[var(--lift)] transition-colors hover:border-border-strong sm:p-5',
                      d.source === 'institute' ? 'border-[rgb(var(--edge-cyan))]' : 'border-border',
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Pill tone={sm.tone}>{sm.label}</Pill>
                        <Pill tone="slate">{d.programme}</Pill>
                        {d.source === 'institute' && <Pill tone="cyan" icon={Sparkles}>Institute notice</Pill>}
                      </div>
                      {d.track && (
                        <Pill tone={TRACK_TONE[d.track.status]} icon={CheckCircle2}>
                          {TRACK_LABELS[d.track.status]}
                        </Pill>
                      )}
                    </div>

                    <h2 className="mt-3 font-montserrat text-[16px] font-bold leading-snug text-white">{d.title}</h2>
                    <p className="mt-0.5 text-[12.5px] font-medium text-calm">
                      {d.companyName} · {d.intake}
                    </p>

                    <div className="mt-3 space-y-1.5 rounded-xl border border-border bg-primary/45 p-3 text-[12.5px]">
                      <div className="flex items-start gap-2 text-white/90">
                        <Calendar size={13} className="mt-0.5 shrink-0 text-accent" />
                        <span>
                          {d.closesOn || d.examOn ? (
                            <>
                              {d.opensOn && `Opens ${day(d.opensOn)} · `}
                              {d.closesOn && <strong className="text-white">Closes {day(d.closesOn)}</strong>}
                              {d.examOn && ` · Exam ${day(d.examOn)}`}
                            </>
                          ) : (
                            d.cycle
                          )}
                        </span>
                      </div>
                      {d.eligibility && <p className="text-calm"><strong className="text-white/80">Eligibility:</strong> {d.eligibility}</p>}
                    </div>

                    {d.stages.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1">
                        {d.stages.map((st, idx) => (
                          <span key={idx} className="rounded-md border border-border bg-primary/40 px-2 py-0.5 text-[11px] text-calm">
                            {idx + 1}. {st}
                          </span>
                        ))}
                      </div>
                    )}

                    {d.note && <p className="mt-2.5 text-[12px] leading-[1.5] text-calm-faint">{d.note}</p>}

                    {/* Prep shortcuts + Tracker */}
                    <div className="mt-auto space-y-3 border-t border-border pt-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {d.applyUrl && (
                          <a
                            href={d.applyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[12px] font-semibold text-accent-on transition-colors hover:bg-accent-hover"
                          >
                            Official portal <ExternalLink size={12} />
                          </a>
                        )}
                        {d.roomId && (
                          <Link
                            to={`/rooms/${d.roomId}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-border-strong bg-primary px-2.5 py-1 text-[12px] font-medium text-white hover:bg-white/10"
                          >
                            <Building2 size={12} /> Company room
                          </Link>
                        )}
                        {d.paperId && (
                          <Link
                            to="/test"
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-primary/60 px-2.5 py-1 text-[12px] font-medium text-calm hover:text-white"
                          >
                            <FilePenLine size={12} /> Written paper
                          </Link>
                        )}
                        {d.hasPsychometric && (
                          <Link
                            to="/test/psychometric"
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-primary/60 px-2.5 py-1 text-[12px] font-medium text-calm hover:text-white"
                          >
                            <Brain size={12} /> 16PF / SJT
                          </Link>
                        )}
                        {d.hasEssay && (
                          <Link
                            to={`/test/essay${d.roomId ? `?company=${d.roomId}` : ''}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-primary/60 px-2.5 py-1 text-[12px] font-medium text-calm hover:text-white"
                          >
                            <FilePenLine size={12} /> 300w Essay
                          </Link>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-medium text-calm">My status:</span>
                        <Select
                          disabled={busyKey === d.key}
                          value={d.track?.status ?? ''}
                          onChange={(e) => void updateTrack(d, e.target.value as DriveTrackStatus | '')}
                          className="h-8 max-w-[180px] text-[12.5px]"
                          aria-label={`Application status for ${d.title}`}
                        >
                          <option value="">Not tracking</option>
                          {(Object.keys(TRACK_LABELS) as DriveTrackStatus[]).map((k) => (
                            <option key={k} value={k}>{TRACK_LABELS[k]}</option>
                          ))}
                        </Select>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <Quiet className="mt-6">No sponsorship drives match your filter.</Quiet>
          )}

          <p className="mt-6 text-[12px] text-calm-faint">
            Note: Recurring cycle windows are compiled from public maritime recruitment schedules. Always confirm exact registration deadlines and eligibility on each shipping company’s official website or your institute notice.
          </p>
        </>
      )}
    </Shell>
  );
}
