/** The curriculum & chapter-wise resource library: weekly progress, chapter-organized PDFs/DPPs with watermarked in-app viewer. */
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Download,
  ExternalLink,
  Eye,
  FileQuestion,
  FileText,
  FolderOpen,
  LayoutGrid,
  Library,
  Link2,
  Lock,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { BankSubject, CourseView, ResourceItem, ResourceKind } from '../../../shared/views';
import { api, words } from '../../api/client';
import { useApi } from '../../api/useApi';
import { PageTitle, Section, day, pending, sentence } from '../../components/parts';
import { ResourceViewerModal } from '../../components/ResourceViewerModal';
import { Shell } from '../../components/Shell';
import { useToast } from '../../components/ui';
import { ArtIcon, BannerArt, IconTile, Pill, ROUND_META, STAGE_GLOW, SafetyPill, SegmentedBar, StandingPill, type Tone } from '../../components/visual';
import { cn } from '../../lib/cn';

type Week = CourseView['weeks'][number];
type Topic = Week['topics'][number];

const KIND_META: Record<ResourceKind, { label: string; tone: Tone; icon: typeof FileText }> = {
  dpp: { label: 'DPP', tone: 'emerald', icon: ClipboardCheck },
  pdf: { label: 'PDF', tone: 'rose', icon: FileText },
  ebook: { label: 'Ebook', tone: 'violet', icon: BookMarked },
  question_bank: { label: 'Question Bank', tone: 'amber', icon: FileQuestion },
  notes: { label: 'Notes', tone: 'blue', icon: BookOpen },
  link: { label: 'Link', tone: 'cyan', icon: Link2 },
};

const SUBJECT_LABEL: Record<BankSubject, string> = {
  physics: 'Physics',
  maths: 'Mathematics',
  chemistry: 'Chemistry',
  english: 'English',
  gk: 'General Knowledge',
  aptitude: 'Aptitude',
  maritime: 'Maritime & Navigation',
  general: 'General & Common',
};

const formatSize = (bytes: number | null) => {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export default function Course() {
  const course = useApi<CourseView>('/learn/course');
  const toast = useToast();
  const d = course.data;
  const now = d?.weeks.find((w) => w.week === d.week) ?? null;

  const [filter, setFilter] = useState<ResourceKind | 'all'>('all');
  const [subjectFilter, setSubjectFilter] = useState<BankSubject | 'all'>('all');
  const [viewMode, setViewMode] = useState<'chapters' | 'grid'>('chapters');
  const [viewer, setViewer] = useState<ResourceItem | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [doneOverrides, setDoneOverrides] = useState<Record<string, boolean>>({});

  const resources = useMemo(
    () => (d?.resources ?? []).map((r) => ({ ...r, completed: doneOverrides[r.id] ?? Boolean(r.completed) })),
    [d?.resources, doneOverrides],
  );

  const presentSubjects = useMemo(() => {
    const set = new Set<BankSubject>();
    for (const r of resources) set.add(r.subject || 'general');
    return Array.from(set);
  }, [resources]);

  const shownResources = useMemo(
    () =>
      resources.filter(
        (r) => (filter === 'all' || r.kind === filter) && (subjectFilter === 'all' || (r.subject || 'general') === subjectFilter),
      ),
    [resources, filter, subjectFilter],
  );

  // Group into Subject -> Chapter hierarchy
  const chapterTree = useMemo(() => {
    const bySubj = new Map<BankSubject, Map<string, ResourceItem[]>>();
    for (const r of shownResources) {
      const s = (r.subject || 'general') as BankSubject;
      const chap = r.chapter?.trim() || 'General Materials';
      if (!bySubj.has(s)) bySubj.set(s, new Map());
      const chapMap = bySubj.get(s)!;
      chapMap.set(chap, [...(chapMap.get(chap) ?? []), r]);
    }
    return Array.from(bySubj.entries()).map(([subject, chapMap]) => ({
      subject,
      label: SUBJECT_LABEL[subject] ?? subject,
      chapters: Array.from(chapMap.entries()).map(([chapter, items]) => ({
        chapter,
        items,
        done: items.filter((i) => i.completed).length,
      })),
    }));
  }, [shownResources]);

  const completedTotal = resources.filter((r) => r.completed).length;

  const toggleComplete = async (r: ResourceItem) => {
    const next = !r.completed;
    setTogglingId(r.id);
    setDoneOverrides((prev) => ({ ...prev, [r.id]: next }));
    try {
      await api.post(`/resources/${r.id}/progress`, { completed: next });
      if (viewer?.id === r.id) setViewer({ ...r, completed: next });
      toast.success(next ? (r.kind === 'dpp' ? 'DPP marked as solved.' : 'Marked as completed.') : 'Marked as unread.');
    } catch (err) {
      setDoneOverrides((prev) => ({ ...prev, [r.id]: !next }));
      toast.error(words(err));
    } finally {
      setTogglingId(null);
    }
  };

  const openViewer = (r: ResourceItem) => {
    setViewer(r);
  };

  return (
    <Shell title="Course">
      <PageTitle note={d && `${d.course ? `${d.course} · ` : ''}${d.weeks.length} weeks${d.startsOn && !d.week ? ` · Starts ${day(d.startsOn)}` : ''}`}>
        Course & Library
      </PageTitle>
      {pending(course) ?? (
        <>
          {now && (
            <div className="settle settle-1 mt-6 overflow-hidden rounded-[18px] border border-border bg-surface shadow-[var(--lift)]">
              <div className={cn('art-stage relative flex flex-wrap items-center justify-between gap-4 overflow-hidden border-b px-5 py-5 sm:px-7 after:pointer-events-none after:absolute after:inset-0', STAGE_GLOW.blue)}>
                <div className="relative z-10 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface/90 px-2.5 py-0.5 text-[12px] font-semibold text-white shadow-sm backdrop-blur-sm">
                      <Sparkles size={12} className="text-[rgb(var(--hue-violet))]" aria-hidden />
                      Week {now.week}/{d!.weeks.length}
                    </span>
                    {now.benchmark && <Pill tone="violet">Benchmark</Pill>}
                    {now.customized && <Pill tone="cyan">Updated by teacher</Pill>}
                  </div>
                  <h2 className="mt-2 font-montserrat text-[21px] font-bold leading-[1.2] tracking-[-0.02em] text-white sm:text-[24px]">{now.title}</h2>
                  {now.summary && <p className="mt-1.5 max-w-[60ch] whitespace-pre-line text-[13.5px] leading-[1.5] text-calm">{now.summary}</p>}
                  {now.topics.length > 0 && (
                    <div className="mt-3 max-w-[240px]">
                      <div className="tnum mb-1 flex justify-between text-[11.5px] font-medium text-calm">
                        <span>Mastered</span>
                        <span>{now.topics.filter((t) => t.standing === 'strong').length}/{now.topics.length}</span>
                      </div>
                      <SegmentedBar
                        value={now.topics.filter((t) => t.standing === 'strong').length}
                        max={now.topics.length}
                        segments={Math.min(10, Math.max(2, now.topics.length))}
                        tone="violet"
                        label="This week's progress"
                      />
                    </div>
                  )}
                </div>
                <BannerArt kind="course" className="relative z-10 hidden h-[92px] w-[92px] shrink-0 sm:block" />
              </div>

              <div className="p-4 sm:p-6">
                {now.topics.length || now.customTopics?.length ? (
                  <>
                    {now.topics.length > 0 && <Topics topics={now.topics} />}
                    {now.customTopics && now.customTopics.length > 0 && <CustomTopicChips list={now.customTopics} className={now.topics.length ? 'mt-3' : ''} />}
                  </>
                ) : (
                  <p className="text-[13.5px] text-calm">Revision & full mock week.</p>
                )}
              </div>
            </div>
          )}

          {/* Library: Chapter-wise PDFs, DPPs, Ebooks & Notes */}
          {resources.length > 0 && (
            <Section
              id="library"
              title="Chapter Notes, DPPs & Library"
              note={`${completedTotal}/${resources.length} completed · Watermarked in-app reader`}
              action={
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('chapters')}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] font-medium transition-colors',
                      viewMode === 'chapters' ? 'border-accent bg-accent text-accent-on' : 'border-border bg-surface text-calm hover:text-white',
                    )}
                  >
                    <FolderOpen size={13} aria-hidden />
                    Chapters
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] font-medium transition-colors',
                      viewMode === 'grid' ? 'border-accent bg-accent text-accent-on' : 'border-border bg-surface text-calm hover:text-white',
                    )}
                  >
                    <LayoutGrid size={13} aria-hidden />
                    All
                  </button>
                </div>
              }
            >
              {/* Filter chips: Kind + Subject */}
              <div className="mb-4 flex flex-wrap items-center gap-1.5">
                {(['all', 'dpp', 'notes', 'pdf', 'ebook', 'question_bank', 'link'] as const).map((k) => {
                  const count = k === 'all' ? resources.length : resources.filter((r) => r.kind === k).length;
                  if (k !== 'all' && count === 0) return null;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setFilter(k)}
                      className={cn(
                        'tnum rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors',
                        filter === k ? 'border-accent bg-accent text-accent-on' : 'border-border bg-surface text-calm hover:border-border-strong hover:text-white',
                      )}
                    >
                      {k === 'all' ? 'All types' : KIND_META[k].label} · {count}
                    </button>
                  );
                })}
                {presentSubjects.length > 1 && (
                  <>
                    <span className="mx-1 h-4 w-px bg-border" aria-hidden />
                    <button
                      type="button"
                      onClick={() => setSubjectFilter('all')}
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors',
                        subjectFilter === 'all' ? 'border-white/40 bg-primary text-white' : 'border-border bg-surface text-calm hover:text-white',
                      )}
                    >
                      All subjects
                    </button>
                    {presentSubjects.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSubjectFilter(s)}
                        className={cn(
                          'rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors',
                          subjectFilter === s ? 'border-white/40 bg-primary text-white' : 'border-border bg-surface text-calm hover:text-white',
                        )}
                      >
                        {SUBJECT_LABEL[s] ?? s}
                      </button>
                    ))}
                  </>
                )}
              </div>

              {viewMode === 'chapters' ? (
                <div className="space-y-3">
                  {chapterTree.map((group, idx) => (
                    <details
                      key={group.subject}
                      open={idx === 0 || subjectFilter !== 'all'}
                      className="group overflow-hidden rounded-[15px] border border-border bg-surface shadow-[var(--lift)]"
                    >
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 hover:bg-primary/40">
                        <div className="flex items-center gap-3">
                          <IconTile icon={FolderOpen} tone="blue" size="sm" />
                          <div>
                            <span className="block text-[15px] font-semibold text-white">{group.label}</span>
                            <span className="tnum block text-[12px] text-calm">
                              {group.chapters.length} {group.chapters.length === 1 ? 'chapter' : 'chapters'} · {group.chapters.reduce((n, c) => n + c.items.length, 0)} items
                            </span>
                          </div>
                        </div>
                        <ChevronDown size={16} className="text-calm transition-transform group-open:rotate-180" aria-hidden />
                      </summary>
                      <div className="space-y-4 border-t border-border bg-primary/25 p-4">
                        {group.chapters.map((ch) => (
                          <div key={ch.chapter}>
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <h4 className="text-[13px] font-semibold uppercase tracking-[0.04em] text-calm">{ch.chapter}</h4>
                              <span className="tnum text-[11.5px] text-calm-faint">
                                {ch.done}/{ch.items.length} done
                              </span>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                              {ch.items.map((r) => (
                                <ResourceCard
                                  key={r.id}
                                  r={r}
                                  busy={togglingId === r.id}
                                  onView={() => openViewer(r)}
                                  onToggle={() => void toggleComplete(r)}
                                />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </details>
                  ))}
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {shownResources.map((r) => (
                    <ResourceCard
                      key={r.id}
                      r={r}
                      busy={togglingId === r.id}
                      onView={() => openViewer(r)}
                      onToggle={() => void toggleComplete(r)}
                    />
                  ))}
                </div>
              )}
            </Section>
          )}

          {/* Compact Written test link banner */}
          <Link to="/test" className="art-stage group mt-6 flex items-center gap-4 rounded-[16px] border p-4 shadow-[var(--lift)] transition-all hover:border-border-strong">
            <ArtIcon kind="written" size="lg" className="transition-transform duration-200 group-hover:scale-[1.06]" />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold text-white">IMU-CET, Psychometric & Essay Prep</span>
              <span className="block text-[12.5px] text-calm">Papers, 16PF & SJT, 300-word essays, and live institute tests</span>
            </span>
            <ArrowRight size={17} className="shrink-0 text-calm transition-transform group-hover:translate-x-0.5 group-hover:text-white" aria-hidden />
          </Link>

          <Section title={now ? 'All weeks' : 'Curriculum'}>
            <div className="space-y-2.5">
              {d!.weeks.map((w) => (
                <WeekRow
                  key={w.week}
                  week={w}
                  resources={resources.filter((r) => r.week === w.week)}
                  state={!d!.week ? 'ahead' : w.week < d!.week ? 'past' : w.week === d!.week ? 'now' : 'ahead'}
                  togglingId={togglingId}
                  onView={openViewer}
                  onToggle={(r) => void toggleComplete(r)}
                />
              ))}
              {d!.extra.length > 0 && (
                <WeekRow
                  week={{ week: 0, title: 'Extra topics', benchmark: false, topics: d!.extra }}
                  resources={[]}
                  state="ahead"
                  togglingId={togglingId}
                  onView={openViewer}
                  onToggle={(r) => void toggleComplete(r)}
                />
              )}
            </div>
          </Section>
        </>
      )}

      <ResourceViewerModal
        resource={viewer}
        fileUrl={viewer?.hasFile ? `/api/v1/resources/${viewer.id}/file` : null}
        onClose={() => setViewer(null)}
        onToggleComplete={(r) => void toggleComplete(r)}
        busyComplete={viewer ? togglingId === viewer.id : false}
      />
    </Shell>
  );
}

function ResourceCard({
  r,
  busy,
  onView,
  onToggle,
}: {
  r: ResourceItem;
  busy: boolean;
  onView: () => void;
  onToggle: () => void;
}) {
  const m = KIND_META[r.kind] ?? KIND_META.pdf;
  const href = r.hasFile ? `/api/v1/resources/${r.id}/file` : r.url || '#';
  return (
    <div
      className={cn(
        'flex flex-col rounded-[14px] border bg-surface p-4 shadow-[var(--lift)] transition-colors hover:border-border-strong',
        r.completed ? 'border-[rgb(var(--edge-emerald))]' : 'border-border',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <IconTile icon={m.icon} tone={m.tone} size="sm" />
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <Pill tone={m.tone}>{m.label}</Pill>
          {r.downloadLocked && <Pill tone="amber" icon={Lock}>Protected</Pill>}
          {r.week && <Pill tone="slate" className="tnum">W{r.week}</Pill>}
        </div>
      </div>
      <h3 className="mt-3 text-[14.5px] font-semibold leading-snug text-white">{r.title}</h3>
      {(r.chapter || r.description) && (
        <p className="mt-1 line-clamp-2 text-[12.5px] leading-[1.45] text-calm">
          {r.chapter ? `${r.chapter}${r.description ? ` · ${r.description}` : ''}` : r.description}
        </p>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <button
          type="button"
          disabled={busy}
          onClick={onToggle}
          className={cn(
            'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium transition-colors',
            r.completed
              ? 'bg-[rgb(var(--tint-emerald))] text-[rgb(var(--hue-emerald))]'
              : 'text-calm hover:bg-primary hover:text-white',
          )}
        >
          <CheckCircle2 size={13} aria-hidden />
          {r.completed ? 'Done' : r.kind === 'dpp' ? 'Mark solved' : 'Mark read'}
        </button>

        <div className="flex items-center gap-1.5">
          {r.hasFile && (
            <button
              type="button"
              onClick={onView}
              className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[12px] font-semibold text-accent-on transition-colors hover:bg-accent-hover"
            >
              <Eye size={13} aria-hidden />
              Read
            </button>
          )}
          {r.hasFile && !r.downloadLocked && (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              title="Download file"
              className="inline-flex items-center gap-1 rounded-lg border border-border-strong bg-primary px-2 py-1 text-[12px] font-semibold text-white transition-colors hover:bg-white/10"
            >
              <Download size={13} aria-hidden />
            </a>
          )}
          {!r.hasFile && r.url && (
            <a
              href={r.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-border-strong bg-primary px-2.5 py-1 text-[12px] font-semibold text-white transition-colors hover:bg-white/10"
            >
              <ExternalLink size={13} aria-hidden />
              Visit
            </a>
          )}
        </div>
      </div>
      {r.hasFile && r.fileSize ? (
        <span className="tnum mt-1.5 text-[11px] text-calm-faint">
          {formatSize(r.fileSize)} · {SUBJECT_LABEL[r.subject || 'general']}
        </span>
      ) : null}
    </div>
  );
}

function CustomTopicChips({ list, className }: { list: Array<{ id: string; name: string; round: 'technical' | 'core' | 'hr' }>; className?: string }) {
  return (
    <div className={cn('flex flex-wrap gap-2', className)}>
      {list.map((t) => {
        const meta = ROUND_META[t.round];
        return (
          <span key={t.id} className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-[13.5px] font-medium text-white">
            <IconTile icon={meta.icon} tone={meta.tone} size="sm" className="!h-6 !w-6 !rounded-md" />
            {t.name}
          </span>
        );
      })}
    </div>
  );
}

function WeekRow({
  week: w,
  resources,
  state,
  togglingId,
  onView,
  onToggle,
}: {
  week: Week;
  resources: ResourceItem[];
  state: 'past' | 'now' | 'ahead';
  togglingId: string | null;
  onView: (r: ResourceItem) => void;
  onToggle: (r: ResourceItem) => void;
}) {
  const strong = w.topics.filter((t) => t.standing === 'strong').length;
  return (
    <details className={cn('group overflow-hidden rounded-[14px] border bg-surface shadow-[var(--lift)]', state === 'now' ? 'border-[rgb(var(--edge-blue))]' : 'border-border')}>
      <summary className="flex cursor-pointer list-none items-center gap-3.5 px-4 py-3.5 hover:bg-primary/40 sm:gap-4">
        <span
          className={cn(
            'tnum flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border text-[14px] font-bold',
            state === 'now'
              ? 'border-transparent bg-accent text-accent-on'
              : state === 'past' && w.topics.length > 0 && strong === w.topics.length
                ? 'border-[rgb(var(--edge-emerald))] bg-[rgb(var(--tint-emerald))] text-[rgb(var(--hue-emerald))]'
                : 'border-border bg-primary text-calm',
          )}
        >
          {w.week || '+'}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className={cn('text-[15px] font-semibold', state === 'ahead' ? 'text-white/85' : 'text-white')}>{w.title}</span>
            {state === 'now' && <Pill tone="blue">Now</Pill>}
            {w.benchmark && <Pill tone="violet">Benchmark</Pill>}
            {resources.length > 0 && <Pill tone="cyan" icon={Library} className="tnum">{resources.length}</Pill>}
          </span>
          <span className="tnum mt-0.5 block text-[12px] text-calm">
            {w.topics.length > 0 ? `${strong}/${w.topics.length} mastered` : w.customTopics?.length ? `${w.customTopics.length} custom topics` : 'Revision & mock'}
          </span>
        </span>
        {w.topics.length > 0 && (
          <div className="hidden w-24 sm:block">
            <SegmentedBar value={strong} max={w.topics.length} segments={Math.min(8, Math.max(2, w.topics.length))} tone={strong === w.topics.length ? 'emerald' : state === 'now' ? 'blue' : 'slate'} label={`Week ${w.week}`} />
          </div>
        )}
        <ChevronDown size={16} className="shrink-0 text-calm transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-border bg-primary/30 p-3.5 sm:p-4">
        {w.summary && <p className="mb-3 whitespace-pre-line text-[13.5px] leading-[1.5] text-calm">{w.summary}</p>}
        {w.topics.length ? <Topics topics={w.topics} /> : !w.customTopics?.length ? <p className="text-[13px] text-calm">Revision on weakest topics.</p> : null}
        {w.customTopics && w.customTopics.length > 0 && <CustomTopicChips list={w.customTopics} className={w.topics.length ? 'mt-3' : ''} />}
        {resources.length > 0 && (
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {resources.map((r) => (
              <ResourceCard key={r.id} r={r} busy={togglingId === r.id} onView={() => onView(r)} onToggle={() => onToggle(r)} />
            ))}
          </div>
        )}
      </div>
    </details>
  );
}

const Topics = ({ topics, className }: { topics: Topic[]; className?: string }) => {
  const focus = topics.findIndex((t) => t.standing === 'weak');
  return (
    <ul className={cn('grid gap-2.5 sm:grid-cols-2', className)}>
      {topics.map((t, idx) => {
        const meta = ROUND_META[t.round];
        const primary = idx === focus;
        return (
          <li key={t.id} className="flex flex-col rounded-[12px] border border-border bg-surface p-3.5 transition-colors hover:border-border-strong">
            <div className="flex items-start gap-3">
              <IconTile icon={t.safety ? ShieldAlert : meta.icon} tone={t.safety ? 'rose' : meta.tone} size="sm" />
              <div className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-semibold leading-snug text-white">{sentence(t.name)}</span>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <StandingPill standing={t.standing} short />
                  {t.safety && <SafetyPill />}
                  {t.read && <Pill tone="emerald" icon={Check}>Read</Pill>}
                </div>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2 border-t border-border pt-2.5">
              <Link
                to={`/lessons/${encodeURIComponent(t.id)}`}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-primary/60 px-2.5 py-1.5 text-[13px] font-medium text-white transition-colors hover:border-border-strong hover:bg-primary"
              >
                <BookOpen size={13} className="text-calm" aria-hidden />
                Lesson
              </Link>
              <Link
                to={`/practice?topic=${encodeURIComponent(t.id)}`}
                className={cn(
                  'inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors',
                  primary
                    ? 'bg-accent text-accent-on hover:bg-accent-hover'
                    : 'border border-border-strong bg-surface text-white hover:bg-primary',
                )}
              >
                Practise
              </Link>
            </div>
          </li>
        );
      })}
    </ul>
  );
};
