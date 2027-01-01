/** Teacher curriculum editor, resource library (ebooks, PDFs, question banks), and custom institute question bank. */
import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BookMarked,
  BookOpen,
  ClipboardCheck,
  Download,
  ExternalLink,
  Eye,
  FileQuestion,
  FileSpreadsheet,
  FileText,
  Library,
  Link2,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { parseCsv } from '../../../shared/csv';
import { TOPICS } from '../../../shared/learning';
import type { BankQuestionItem, BankSubject, CurriculumTopicRef, CurriculumWeekItem, ResourceItem, ResourceKind, TeachCurriculumView } from '../../../shared/views';
import { api, words } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { MathText, QuestionMedia } from '../../components/MathText';
import { ResourceViewerModal } from '../../components/ResourceViewerModal';
import { Shell } from '../../components/Shell';
import { PageTitle, Stale, Wrong, day, pending, sentence } from '../../components/parts';
import { ArtIcon, IconTile, Pill, ROUND_META, type Tone } from '../../components/visual';
import { Button, Input, Modal, Select, Textarea, useConfirm, useToast } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useInstitute } from '../../lib/institute';
import { BatchSelect, useBatches } from './shared';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-[13px] font-medium text-calm">{label}</span>
      {children}
    </label>
  );
}

const KIND_META: Record<ResourceKind, { label: string; tone: Tone; icon: typeof FileText }> = {
  dpp: { label: 'DPP', tone: 'emerald', icon: ClipboardCheck },
  pdf: { label: 'PDF', tone: 'rose', icon: FileText },
  ebook: { label: 'Ebook', tone: 'violet', icon: BookMarked },
  question_bank: { label: 'Question Bank', tone: 'amber', icon: FileQuestion },
  notes: { label: 'Study Notes', tone: 'blue', icon: BookOpen },
  link: { label: 'Web Link', tone: 'cyan', icon: Link2 },
};

const SUBJECTS: Array<{ id: BankSubject; label: string }> = [
  { id: 'physics', label: 'Physics' },
  { id: 'maths', label: 'Maths' },
  { id: 'chemistry', label: 'Chemistry' },
  { id: 'english', label: 'English' },
  { id: 'gk', label: 'General Knowledge' },
  { id: 'aptitude', label: 'Aptitude' },
  { id: 'maritime', label: 'Maritime / Navigation' },
  { id: 'general', label: 'General' },
];

const formatSize = (bytes: number | null) => {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

type Tab = 'curriculum' | 'resources' | 'bank';

export default function Curriculum() {
  const { on } = useInstitute();
  const view = useApi<TeachCurriculumView>(on('/teach/curriculum'));
  const batches = useBatches();
  const [tab, setTab] = useState<Tab>('curriculum');
  const [editingWeek, setEditingWeek] = useState<CurriculumWeekItem | null>(null);
  const [addingResource, setAddingResource] = useState(false);
  const [addingQuestion, setAddingQuestion] = useState(false);
  const [bulkImport, setBulkImport] = useState(false);

  const d = view.data;
  const nextWeekNum = d ? Math.min(26, Math.max(14, (d.weeks[d.weeks.length - 1]?.week ?? 13) + 1)) : 14;

  return (
    <Shell width="wide" title="Curriculum & Library">
      <PageTitle
        note="Customize the weekly curriculum, upload ebooks, PDFs and study resources, and build your institute's question bank."
        actions={
          <div className="flex flex-wrap gap-2">
            {tab === 'curriculum' && d?.canEditAll && (
              <Button
                variant="secondary"
                leftIcon={<Plus size={15} />}
                onClick={() => setEditingWeek({ week: nextWeekNum, title: `Week ${nextWeekNum}`, summary: '', benchmark: false, topics: [], customized: false, updatedAt: null })}
              >
                Add week
              </Button>
            )}
            {tab === 'resources' && (
              <Button leftIcon={<Upload size={15} />} onClick={() => setAddingResource(true)}>Add resource</Button>
            )}
            {tab === 'bank' && (
              <>
                <Button variant="secondary" leftIcon={<FileSpreadsheet size={15} />} onClick={() => setBulkImport(true)}>Bulk CSV / paste</Button>
                <Button leftIcon={<Plus size={15} />} onClick={() => setAddingQuestion(true)}>Add question</Button>
              </>
            )}
          </div>
        }
      >
        Curriculum & Library
      </PageTitle>

      {/* Clean tab bar */}
      <div className="mt-5 flex flex-wrap gap-2 border-b border-border pb-3">
        {([
          { id: 'curriculum', label: 'Curriculum', count: d?.weeks.length ?? 0, icon: BookOpen },
          { id: 'resources', label: 'Resources & Ebooks', count: d?.resources.length ?? 0, icon: Library },
          { id: 'bank', label: 'Question Bank', count: d?.bank.length ?? 0, icon: FileQuestion },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-[13.5px] font-semibold transition-colors',
              tab === t.id ? 'border-accent bg-accent text-accent-on' : 'border-border bg-surface text-calm hover:border-border-strong hover:text-white',
            )}
          >
            <t.icon size={15} aria-hidden />
            {t.label}
            <span className={cn('tnum rounded-full px-1.5 py-0.5 text-[11px]', tab === t.id ? 'bg-black/20 text-accent-on' : 'bg-primary text-calm')}>{t.count}</span>
          </button>
        ))}
      </div>

      {pending(view) ?? (
        <>
          {tab === 'curriculum' && (
            <WeeksTab
              weeks={d!.weeks}
              resources={d!.resources}
              canEdit={d!.canEditAll}
              onEdit={setEditingWeek}
              onChanged={() => void view.reload()}
            />
          )}
          {tab === 'resources' && (
            <ResourcesTab
              resources={d!.resources}
              onAdd={() => setAddingResource(true)}
              onChanged={() => void view.reload()}
            />
          )}
          {tab === 'bank' && (
            <BankTab
              questions={d!.bank}
              onAdd={() => setAddingQuestion(true)}
              onBulk={() => setBulkImport(true)}
              onChanged={() => void view.reload()}
            />
          )}
        </>
      )}

      {editingWeek && (
        <WeekEditorModal
          week={editingWeek}
          onClose={() => setEditingWeek(null)}
          onSaved={() => { setEditingWeek(null); void view.reload(); }}
        />
      )}
      <ResourceModal
        open={addingResource}
        batches={batches.data?.batches ?? []}
        onClose={() => setAddingResource(false)}
        onSaved={() => { setAddingResource(false); void view.reload(); }}
      />
      <QuestionModal
        open={addingQuestion}
        onClose={() => setAddingQuestion(false)}
        onSaved={() => { setAddingQuestion(false); void view.reload(); }}
      />
      <BulkQuestionModal
        open={bulkImport}
        onClose={() => setBulkImport(false)}
        onSaved={() => { setBulkImport(false); void view.reload(); }}
      />
      <Stale problem={d ? view.problem : null} />
    </Shell>
  );
}

function WeeksTab({
  weeks,
  resources,
  canEdit,
  onEdit,
  onChanged,
}: {
  weeks: CurriculumWeekItem[];
  resources: ResourceItem[];
  canEdit: boolean;
  onEdit: (w: CurriculumWeekItem) => void;
  onChanged: () => void;
}) {
  const { on } = useInstitute();
  const ask = useConfirm();
  const toast = useToast();

  const resetWeek = async (w: CurriculumWeekItem) => {
    const ok = await ask({ title: `Reset Week ${w.week}?`, body: 'This removes your custom edits for this week and restores the default curriculum.', action: 'Reset', cancel: 'Keep edits' });
    if (!ok) return;
    try {
      await api.delete(on(`/teach/curriculum/${w.week}`));
      toast.success(`Week ${w.week} reset.`);
      onChanged();
    } catch (err) {
      toast.error(words(err));
    }
  };

  return (
    <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {weeks.map((w) => {
        const resCount = resources.filter((r) => r.week === w.week).length;
        return (
          <div key={w.week} className={cn('flex flex-col rounded-[15px] border bg-surface p-4 shadow-[var(--lift)]', w.customized ? 'border-[rgb(var(--edge-cyan))]' : 'border-border')}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="tnum flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-primary text-[13px] font-bold text-white">W{w.week}</span>
                {w.customized && <Pill tone="cyan">Customized</Pill>}
                {w.benchmark && <Pill tone="violet">Benchmark</Pill>}
              </div>
              {canEdit && (
                <div className="flex items-center gap-1">
                  {w.customized && (
                    <button type="button" onClick={() => void resetWeek(w)} title="Reset to default" className="rounded-lg p-1.5 text-calm hover:bg-primary hover:text-white">
                      <RotateCcw size={14} />
                    </button>
                  )}
                  <button type="button" onClick={() => onEdit(w)} title="Edit week" className="rounded-lg p-1.5 text-calm hover:bg-primary hover:text-white">
                    <Pencil size={14} />
                  </button>
                </div>
              )}
            </div>
            <h3 className="mt-2.5 text-[15px] font-semibold leading-snug text-white">{w.title}</h3>
            {w.summary && <p className="mt-1 line-clamp-2 text-[12.5px] leading-[1.45] text-calm">{w.summary}</p>}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {w.topics.slice(0, 5).map((t) => (
                <span key={t.id} className="inline-flex items-center gap-1 rounded-md border border-border bg-primary/60 px-2 py-0.5 text-[11.5px] text-calm">
                  {sentence(t.name)}
                </span>
              ))}
              {w.topics.length > 5 && <span className="tnum text-[11.5px] text-calm-faint">+{w.topics.length - 5} more</span>}
              {!w.topics.length && <span className="text-[12px] text-calm-faint">Revision / mock week</span>}
            </div>
            <div className="mt-auto flex items-center justify-between border-t border-border pt-3 text-[12px] text-calm-faint">
              <span className="tnum">{w.topics.length} topics{resCount > 0 ? ` · ${resCount} resources` : ''}</span>
              {canEdit && (
                <button type="button" onClick={() => onEdit(w)} className="font-semibold text-white hover:underline">
                  Edit
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function WeekEditorModal({ week, onClose, onSaved }: { week: CurriculumWeekItem; onClose: () => void; onSaved: () => void }) {
  const { on } = useInstitute();
  const toast = useToast();
  const save = useAction();
  const [title, setTitle] = useState(week.title);
  const [summary, setSummary] = useState(week.summary);
  const [benchmark, setBenchmark] = useState(week.benchmark);
  const [topics, setTopics] = useState<CurriculumTopicRef[]>(week.topics);
  const [pickBuiltIn, setPickBuiltIn] = useState('');
  const [customName, setCustomName] = useState('');
  const [customRound, setCustomRound] = useState<'technical' | 'core' | 'hr'>('technical');

  const addBuiltIn = () => {
    const found = TOPICS.find((t) => t.id === pickBuiltIn);
    if (!found || topics.some((x) => x.id === found.id)) return;
    setTopics((prev) => [...prev, { id: found.id, name: found.name, round: found.round }]);
    setPickBuiltIn('');
  };

  const addCustom = () => {
    const clean = customName.trim();
    if (!clean) return;
    const id = `custom.${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 6)}`;
    setTopics((prev) => [...prev, { id, name: clean, round: customRound, custom: true }]);
    setCustomName('');
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save.run(async () => {
      await api.put(on(`/teach/curriculum/${week.week}`), { title, summary, benchmark, topics });
      toast.success(`Week ${week.week} updated.`);
      onSaved();
    });
  };

  return (
    <Modal open onClose={onClose} title={`Edit Week ${week.week}`}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Week title">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={160} />
        </Field>
        <Field label="Weekly notes / objectives (shown to students)">
          <Textarea rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Key focus areas, reading guidance, or targets..." maxLength={1200} />
        </Field>
        <label className="flex items-center gap-2 text-[13.5px] text-white">
          <input type="checkbox" checked={benchmark} onChange={(e) => setBenchmark(e.target.checked)} className="h-4 w-4 accent-white" />
          Mark as benchmark / progress test week
        </label>

        <div className="space-y-2.5 rounded-xl border border-border bg-primary/40 p-3.5">
          <div className="text-[13px] font-semibold text-white">Topics in Week {week.week} ({topics.length})</div>
          <div className="flex flex-wrap gap-1.5">
            {topics.map((t) => (
              <span key={t.id} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 text-[12.5px] text-white">
                <span className="text-[11px] uppercase text-calm">{ROUND_META[t.round].short}</span>
                {sentence(t.name)}
                <button type="button" onClick={() => setTopics((p) => p.filter((x) => x.id !== t.id))} className="text-calm hover:text-white" aria-label={`Remove ${t.name}`}>×</button>
              </span>
            ))}
            {!topics.length && <span className="text-[12.5px] text-calm">No topics selected.</span>}
          </div>

          <div className="flex gap-2 pt-2">
            <Select value={pickBuiltIn} onChange={(e) => setPickBuiltIn(e.target.value)} className="flex-1">
              <option value="">Add built-in syllabus topic...</option>
              {TOPICS.filter((t) => !topics.some((x) => x.id === t.id)).map((t) => (
                <option key={t.id} value={t.id}>{sentence(t.name)} ({ROUND_META[t.round].short})</option>
              ))}
            </Select>
            <Button type="button" size="sm" variant="secondary" disabled={!pickBuiltIn} onClick={addBuiltIn}>Add</Button>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Input value={customName} onChange={(e) => setCustomName(e.target.value)} placeholder="Or add a custom topic..." className="min-w-[160px] flex-1" />
            <Select value={customRound} onChange={(e) => setCustomRound(e.target.value as 'technical' | 'core' | 'hr')} className="w-36">
              <option value="technical">Fundamentals</option>
              <option value="core">Ship & safety</option>
              <option value="hr">Personal / HR</option>
            </Select>
            <Button type="button" size="sm" variant="secondary" disabled={!customName.trim()} onClick={addCustom}>Add</Button>
          </div>
        </div>

        <Wrong>{save.problem}</Wrong>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.busy}>Save week</Button>
        </div>
      </form>
    </Modal>
  );
}

function ResourcesTab({ resources, onAdd, onChanged }: { resources: ResourceItem[]; onAdd: () => void; onChanged: () => void }) {
  const { on } = useInstitute();
  const [kind, setKind] = useState<ResourceKind | 'all'>('all');
  const [subject, setSubject] = useState<BankSubject | 'all'>('all');
  const [preview, setPreview] = useState<ResourceItem | null>(null);
  const ask = useConfirm();
  const toast = useToast();

  const shown = resources.filter(
    (r) => (kind === 'all' || r.kind === kind) && (subject === 'all' || (r.subject || 'general') === subject),
  );

  const toggleLock = async (r: ResourceItem) => {
    try {
      await api.patch(on(`/teach/resources/${r.id}`), { downloadLocked: !r.downloadLocked });
      toast.success(r.downloadLocked ? 'Download lock turned off.' : 'Download lock enabled (watermarked view-only).');
      onChanged();
    } catch (err) {
      toast.error(words(err));
    }
  };

  const remove = async (r: ResourceItem) => {
    const ok = await ask({ title: `Delete "${r.title}"?`, body: 'Students will no longer be able to open or download this resource.', action: 'Delete', cancel: 'Keep' });
    if (!ok) return;
    try {
      await api.delete(on(`/teach/resources/${r.id}`));
      toast.success('Resource removed.');
      onChanged();
    } catch (err) {
      toast.error(words(err));
    }
  };

  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center gap-1.5">
        {(['all', 'dpp', 'notes', 'pdf', 'ebook', 'question_bank', 'link'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={cn(
              'tnum rounded-full border px-3 py-1 text-[12px] font-medium transition-colors',
              kind === k ? 'border-accent bg-accent text-accent-on' : 'border-border bg-surface text-calm hover:border-border-strong hover:text-white',
            )}
          >
            {k === 'all' ? 'All' : KIND_META[k].label} · {k === 'all' ? resources.length : resources.filter((r) => r.kind === k).length}
          </button>
        ))}
        <Select value={subject} onChange={(e) => setSubject(e.target.value as BankSubject | 'all')} className="ml-auto w-44">
          <option value="all">All subjects</option>
          {SUBJECTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </Select>
      </div>

      {shown.length ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((r) => {
            const m = KIND_META[r.kind] ?? KIND_META.pdf;
            const href = r.hasFile ? on(`/api/v1/teach/resources/${r.id}/file`) : r.url || '#';
            return (
              <div key={r.id} className="flex flex-col rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]">
                <div className="flex items-start justify-between gap-2">
                  <IconTile icon={m.icon} tone={m.tone} size="sm" />
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <Pill tone={m.tone}>{m.label}</Pill>
                    {r.downloadLocked && <Pill tone="amber" icon={Lock}>Locked</Pill>}
                    {r.week && <Pill tone="slate" className="tnum">W{r.week}</Pill>}
                    {r.batchName && <Pill tone="slate">{r.batchName}</Pill>}
                  </div>
                </div>
                <h3 className="mt-3 text-[15px] font-semibold leading-snug text-white">{r.title}</h3>
                <p className="mt-0.5 text-[12px] text-calm-faint">
                  {SUBJECTS.find((s) => s.id === r.subject)?.label ?? 'General'}
                  {r.chapter ? ` · ${r.chapter}` : ''}
                  {typeof r.completedCount === 'number' && r.completedCount > 0 ? ` · ${r.completedCount} done` : ''}
                </p>
                {r.description && <p className="mt-1 line-clamp-2 text-[12.5px] text-calm">{r.description}</p>}
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3">
                  <span className="tnum truncate text-[11.5px] text-calm-faint">
                    {r.hasFile ? `${formatSize(r.fileSize)} · ${day(r.createdAt)}` : `${r.author} · ${day(r.createdAt)}`}
                  </span>
                  <div className="flex items-center gap-1">
                    {r.hasFile && (
                      <button
                        type="button"
                        onClick={() => void toggleLock(r)}
                        title={r.downloadLocked ? 'Unlock downloads' : 'Lock downloads (watermarked view-only)'}
                        className={cn(
                          'rounded-lg p-1.5 transition-colors hover:bg-primary',
                          r.downloadLocked ? 'text-[rgb(var(--hue-amber))]' : 'text-calm hover:text-white',
                        )}
                      >
                        {r.downloadLocked ? <Lock size={14} /> : <Unlock size={14} />}
                      </button>
                    )}
                    {r.hasFile ? (
                      <button
                        type="button"
                        onClick={() => setPreview(r)}
                        className="inline-flex items-center gap-1 rounded-lg border border-border-strong bg-primary px-2.5 py-1 text-[12px] font-semibold text-white hover:bg-white/10"
                      >
                        <Eye size={12} />
                        Preview
                      </button>
                    ) : (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-border-strong bg-primary px-2.5 py-1 text-[12px] font-semibold text-white hover:bg-white/10"
                      >
                        <ExternalLink size={12} />
                        Open
                      </a>
                    )}
                    <button type="button" onClick={() => void remove(r)} className="rounded-lg p-1.5 text-calm hover:bg-primary hover:text-warning" aria-label={`Delete ${r.title}`}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="art-stage mt-6 rounded-[18px] border border-dashed p-10 text-center">
          <ArtIcon kind="library" size="xl" className="mx-auto" />
          <p className="mt-3 text-[15px] font-semibold text-white">No resources uploaded yet</p>
          <p className="mt-1 text-[13px] text-calm">Upload chapter-wise PDF notes, DPPs, ebooks, or question banks with optional watermark download lock.</p>
          <Button className="mt-4" leftIcon={<Upload size={15} />} onClick={onAdd}>Add first resource</Button>
        </div>
      )}

      <ResourceViewerModal
        resource={preview}
        fileUrl={preview?.hasFile ? on(`/api/v1/teach/resources/${preview.id}/file`) : null}
        onClose={() => setPreview(null)}
      />
    </div>
  );
}

function ResourceModal({ open, batches, onClose, onSaved }: { open: boolean; batches: Array<{ id: string; name: string }>; onClose: () => void; onSaved: () => void }) {
  const { on } = useInstitute();
  const toast = useToast();
  const save = useAction();
  const [kind, setKind] = useState<ResourceKind>('dpp');
  const [subject, setSubject] = useState<BankSubject>('physics');
  const [chapter, setChapter] = useState('');
  const [downloadLocked, setDownloadLocked] = useState(true);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [week, setWeek] = useState('');
  const [batchId, setBatchId] = useState('');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<{ name: string; mimeType: string; size: number; dataBase64: string } | null>(null);
  const [fileErr, setFileErr] = useState<string | null>(null);

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    setFileErr(null);
    const f = e.target.files?.[0];
    if (!f) return setFile(null);
    if (f.size > 20 * 1024 * 1024) {
      setFileErr('Files must be 20 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const b64 = result.includes(',') ? result.split(',')[1]! : result;
      const guessedMime = f.type || (f.name.endsWith('.pdf') ? 'application/pdf' : f.name.endsWith('.epub') ? 'application/epub+zip' : f.name.endsWith('.csv') ? 'text/csv' : f.name.endsWith('.json') ? 'application/json' : 'text/plain');
      setFile({ name: f.name, mimeType: guessedMime, size: f.size, dataBase64: b64 });
      if (!title.trim()) setTitle(f.name.replace(/\.[^.]+$/, ''));
    };
    reader.readAsDataURL(f);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save.run(async () => {
      await api.post(on('/teach/resources'), {
        kind,
        subject,
        chapter,
        downloadLocked,
        title,
        description,
        week: week ? Number(week) : null,
        batchId: batchId || null,
        url: url.trim() || null,
        ...(file ? { file: { name: file.name, mimeType: file.mimeType, dataBase64: file.dataBase64 } } : {}),
      });
      toast.success('Resource added.');
      setTitle('');
      setChapter('');
      setDescription('');
      setUrl('');
      setFile(null);
      onSaved();
    });
  };

  return (
    <Modal open={open} onClose={onClose} title="Add chapter resource or DPP">
      <form onSubmit={submit} className="space-y-3.5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Type">
            <Select value={kind} onChange={(e) => setKind(e.target.value as ResourceKind)}>
              <option value="dpp">DPP (Daily Practice Problem)</option>
              <option value="notes">Chapter Study Notes</option>
              <option value="pdf">PDF Document</option>
              <option value="ebook">Ebook (PDF / EPUB)</option>
              <option value="question_bank">Question Bank</option>
              <option value="link">Web Link</option>
            </Select>
          </Field>
          <Field label="Subject folder">
            <Select value={subject} onChange={(e) => setSubject(e.target.value as BankSubject)}>
              {SUBJECTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Chapter / module (optional)">
            <Input value={chapter} onChange={(e) => setChapter(e.target.value)} placeholder="e.g. Ch 3 · Electrostatics" maxLength={140} />
          </Field>
          <Field label="Week (optional)">
            <Select value={week} onChange={(e) => setWeek(e.target.value)}>
              <option value="">All weeks / Library</option>
              {Array.from({ length: 16 }, (_, i) => i + 1).map((w) => <option key={w} value={w}>Week {w}</option>)}
            </Select>
          </Field>
        </div>

        <Field label="Title">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Electrostatics DPP #4 (25 PYQs)" required maxLength={180} />
        </Field>

        <Field label="Short note (optional)">
          <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What students should focus on..." maxLength={1500} />
        </Field>

        {batches.length > 0 && (
          <Field label="Visible to">
            <BatchSelect batches={batches as never} none="All batches in institute" value={batchId} onChange={(e) => setBatchId(e.target.value)} />
          </Field>
        )}

        <Field label="Upload file (PDF, EPUB, DOCX, TXT, CSV, JSON — max 20 MB)">
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-border-strong bg-primary/50 px-4 py-3 text-[13.5px] text-calm hover:border-white/40 hover:text-white">
            <span className="flex items-center gap-2 truncate">
              <Upload size={16} />
              {file ? `${file.name} (${formatSize(file.size)})` : 'Choose file to upload'}
            </span>
            <input type="file" accept=".pdf,.epub,.docx,.txt,.csv,.md,.json" onChange={onFile} className="sr-only" />
          </label>
          {fileErr && <p className="mt-1 text-[12.5px] text-warning">{fileErr}</p>}
        </Field>

        <label className="flex items-start gap-2.5 rounded-xl border border-border bg-primary/40 px-3.5 py-2.5 text-[13px] text-white">
          <input type="checkbox" checked={downloadLocked} onChange={(e) => setDownloadLocked(e.target.checked)} className="mt-0.5 h-4 w-4 accent-white" />
          <span>
            <span className="block font-medium">Protect with student watermark & lock downloads</span>
            <span className="block text-[12px] text-calm">Opens inside NERV’s watermarked viewer with download & print shortcuts hidden.</span>
          </span>
        </label>

        <Field label="Or paste an external URL (https://...)">
          <Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." />
        </Field>

        <Wrong>{save.problem}</Wrong>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.busy}>Save resource</Button>
        </div>
      </form>
    </Modal>
  );
}

function BankTab({ questions, onAdd, onBulk, onChanged }: { questions: BankQuestionItem[]; onAdd: () => void; onBulk: () => void; onChanged: () => void }) {
  const { on } = useInstitute();
  const [subject, setSubject] = useState('');
  const [search, setSearch] = useState('');
  const ask = useConfirm();
  const toast = useToast();

  const shown = questions.filter((q) => (!subject || q.subject === subject) && (!search.trim() || q.text.toLowerCase().includes(search.toLowerCase()) || q.topic.toLowerCase().includes(search.toLowerCase())));

  const remove = async (q: BankQuestionItem) => {
    const ok = await ask({ title: 'Delete question?', body: 'It will be removed from your institute question bank (existing tests keep their own copy).', action: 'Delete', cancel: 'Keep' });
    if (!ok) return;
    try {
      await api.delete(on(`/teach/question-bank/${q.id}`));
      toast.success('Question removed.');
      onChanged();
    } catch (err) {
      toast.error(words(err));
    }
  };

  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[200px] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-calm" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search questions or topics..." className="pl-9" />
        </div>
        <Select value={subject} onChange={(e) => setSubject(e.target.value)} className="w-44">
          <option value="">All subjects</option>
          {SUBJECTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </Select>
      </div>

      {shown.length ? (
        <ul className="mt-4 space-y-2.5">
          {shown.map((q) => (
            <li key={q.id} className="rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Pill tone="blue">{SUBJECTS.find((s) => s.id === q.subject)?.label ?? q.subject}</Pill>
                  {q.topic && <Pill tone="slate">{q.topic}</Pill>}
                  <Pill tone="slate">L{q.level}</Pill>
                </div>
                <button type="button" onClick={() => void remove(q)} className="rounded-lg p-1.5 text-calm hover:bg-primary hover:text-warning" aria-label="Delete question">
                  <Trash2 size={14} />
                </button>
              </div>
              <p className="mt-2.5 whitespace-pre-line text-[14.5px] font-medium text-white"><MathText text={q.text} /></p>
              <QuestionMedia imageUrl={q.imageUrl} />
              <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
                {q.options.map((opt, idx) => (
                  <div key={idx} className={cn('rounded-lg border px-2.5 py-1.5 text-[13px]', idx === q.answer ? 'border-[rgb(var(--edge-emerald))] bg-[rgb(var(--tint-emerald))]/45 text-white font-medium' : 'border-border bg-primary/30 text-calm')}>
                    {String.fromCharCode(65 + idx)}. <MathText text={opt} />
                  </div>
                ))}
              </div>
              {q.solution && <p className="mt-2 text-[12.5px] text-calm">Solution: <MathText text={q.solution} /></p>}
            </li>
          ))}
        </ul>
      ) : (
        <div className="art-stage mt-6 rounded-[18px] border border-dashed p-10 text-center">
          <ArtIcon kind="written" size="xl" className="mx-auto" />
          <p className="mt-3 text-[15px] font-semibold text-white">Build your custom question bank</p>
          <p className="mt-1 text-[13px] text-calm">Questions saved here can be picked directly when creating custom tests.</p>
          <div className="mt-4 flex justify-center gap-2">
            <Button variant="secondary" leftIcon={<Upload size={15} />} onClick={onBulk}>Bulk paste</Button>
            <Button leftIcon={<Plus size={15} />} onClick={onAdd}>Add question</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function QuestionModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { on } = useInstitute();
  const toast = useToast();
  const save = useAction();
  const [subject, setSubject] = useState<BankSubject>('physics');
  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState(2);
  const [text, setText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [opts, setOpts] = useState<[string, string, string, string]>(['', '', '', '']);
  const [answer, setAnswer] = useState(0);
  const [solution, setSolution] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save.run(async () => {
      await api.post(on('/teach/question-bank'), {
        questions: [{ subject, topic, level, text, options: opts, answer, solution, imageUrl: imageUrl.trim() || null }],
      });
      toast.success('Question saved to bank.');
      setText('');
      setImageUrl('');
      setOpts(['', '', '', '']);
      setSolution('');
      onSaved();
    });
  };

  return (
    <Modal open={open} onClose={onClose} title="Add question to bank">
      <form onSubmit={submit} className="space-y-3.5">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Subject">
            <Select value={subject} onChange={(e) => setSubject(e.target.value as BankSubject)}>
              {SUBJECTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
          </Field>
          <Field label="Topic">
            <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Buoyancy" />
          </Field>
          <Field label="Difficulty">
            <Select value={String(level)} onChange={(e) => setLevel(Number(e.target.value))}>
              <option value="1">1 - Easy</option>
              <option value="2">2 - Standard</option>
              <option value="3">3 - Hard</option>
            </Select>
          </Field>
        </div>
        <Field label="Question (supports LaTeX math like $F = \\frac{mv^2}{r}$)">
          <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} required placeholder="Enter the question text..." />
        </Field>
        {text.includes('$') && (
          <div className="rounded-lg border border-border bg-primary/40 px-3 py-2 text-[13.5px] text-white">
            <span className="mr-2 text-[11px] uppercase text-calm">Preview:</span>
            <MathText text={text} />
          </div>
        )}
        <Field label="Diagram image URL (optional https://...)">
          <Input type="url" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://..." />
        </Field>
        <div className="grid gap-2 sm:grid-cols-2">
          {opts.map((v, i) => (
            <Field key={i} label={`Option ${String.fromCharCode(65 + i)}${answer === i ? ' (Right)' : ''}`}>
              <Input
                value={v}
                required
                onChange={(e) => setOpts((p) => p.map((x, idx) => (idx === i ? e.target.value : x)) as [string, string, string, string])}
              />
            </Field>
          ))}
        </div>
        <Field label="Correct option">
          <Select value={String(answer)} onChange={(e) => setAnswer(Number(e.target.value))}>
            <option value="0">Option A</option>
            <option value="1">Option B</option>
            <option value="2">Option C</option>
            <option value="3">Option D</option>
          </Select>
        </Field>
        <Field label="Solution / explanation (supports $...$ math)">
          <Textarea rows={2} value={solution} onChange={(e) => setSolution(e.target.value)} placeholder="Brief explanation shown after submission..." />
        </Field>
        <Wrong>{save.problem}</Wrong>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.busy}>Save question</Button>
        </div>
      </form>
    </Modal>
  );
}

const VALID_SUBJECTS = new Set<string>(SUBJECTS.map((s) => s.id));
const CSV_TEMPLATE = [
  'subject,topic,level,question,option_a,option_b,option_c,option_d,answer,solution',
  'physics,Kinematics,2,"A car accelerates from rest at $2\\text{ m/s}^2$ for 5 s. Distance covered is?",10 m,25 m,50 m,20 m,B,"$s = \\frac{1}{2}at^2 = \\frac{1}{2}(2)(25) = 25$ m."',
  'maths,Trigonometry,1,"Value of $\\sin^2 30^\\circ + \\cos^2 30^\\circ$ is?",0,1,0.5,2,B,"Fundamental identity $\\sin^2\\theta + \\cos^2\\theta = 1$."',
].join('\n');

function BulkQuestionModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { on } = useInstitute();
  const toast = useToast();
  const save = useAction();
  const [mode, setMode] = useState<'csv' | 'paste'>('csv');
  const [subject, setSubject] = useState<BankSubject>('physics');
  const [topic, setTopic] = useState('');
  const [raw, setRaw] = useState('');
  const [csvName, setCsvName] = useState<string | null>(null);
  const [csvRows, setCsvRows] = useState<Array<{ subject: BankSubject; topic: string; level: number; text: string; options: [string, string, string, string]; answer: number; solution: string }>>([]);
  const [parseErr, setParseErr] = useState<string | null>(null);

  const downloadTemplate = () => {
    const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nerv-questions-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const onCsvFile = (e: ChangeEvent<HTMLInputElement>) => {
    setParseErr(null);
    const f = e.target.files?.[0];
    if (!f) return;
    setCsvName(f.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const rows = parseCsv(content);
      if (rows.length < 2) {
        setParseErr('CSV file needs a header row and at least one question row.');
        setCsvRows([]);
        return;
      }
      const header = rows[0]!.map((h) => h.trim().toLowerCase());
      const col = (names: string[]) => header.findIndex((h) => names.includes(h));
      const iSub = col(['subject']);
      const iTop = col(['topic', 'chapter']);
      const iLvl = col(['level', 'difficulty']);
      const iQ = col(['question', 'text', 'q']);
      const iA = col(['option_a', 'a', 'opt_a', 'option1']);
      const iB = col(['option_b', 'b', 'opt_b', 'option2']);
      const iC = col(['option_c', 'c', 'opt_c', 'option3']);
      const iD = col(['option_d', 'd', 'opt_d', 'option4']);
      const iAns = col(['answer', 'correct', 'right']);
      const iSol = col(['solution', 'explanation']);
      if (iQ < 0 || iA < 0 || iB < 0 || iC < 0 || iD < 0 || iAns < 0) {
        setParseErr('Missing required columns. Download the template CSV for exact headers (question, option_a..d, answer).');
        setCsvRows([]);
        return;
      }
      const parsed: typeof csvRows = [];
      for (let r = 1; r < rows.length; r++) {
        const line = rows[r]!;
        const qText = (line[iQ] ?? '').trim();
        if (!qText) continue;
        const opts: [string, string, string, string] = [
          (line[iA] ?? '').trim(),
          (line[iB] ?? '').trim(),
          (line[iC] ?? '').trim(),
          (line[iD] ?? '').trim(),
        ];
        if (opts.some((o) => !o)) {
          setParseErr(`Row ${r + 1}: all four options are required.`);
          return;
        }
        const key = (line[iAns] ?? '').trim().toUpperCase();
        const ans = ['A', '1'].includes(key) ? 0 : ['B', '2'].includes(key) ? 1 : ['C', '3'].includes(key) ? 2 : ['D', '4'].includes(key) ? 3 : -1;
        if (ans < 0) {
          setParseErr(`Row ${r + 1}: answer must be A, B, C, D or 1-4.`);
          return;
        }
        const rawSub = (iSub >= 0 ? line[iSub] ?? '' : '').trim().toLowerCase();
        const subj = (VALID_SUBJECTS.has(rawSub) ? rawSub : subject) as BankSubject;
        const lvlNum = iLvl >= 0 ? Number(line[iLvl]) : 2;
        parsed.push({
          subject: subj,
          topic: (iTop >= 0 ? line[iTop] ?? '' : '').trim() || topic,
          level: lvlNum >= 1 && lvlNum <= 3 ? Math.round(lvlNum) : 2,
          text: qText,
          options: opts,
          answer: ans,
          solution: iSol >= 0 ? (line[iSol] ?? '').trim() : '',
        });
      }
      if (!parsed.length) {
        setParseErr('No valid questions found in that CSV file.');
        return;
      }
      if (parsed.length > 200) {
        setParseErr('Import up to 200 questions per CSV file.');
        return;
      }
      setCsvRows(parsed);
    };
    reader.readAsText(f);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setParseErr(null);
    let parsed = csvRows;
    if (mode === 'paste') {
      const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      parsed = [];
      for (let i = 0; i < lines.length; i++) {
        const parts = lines[i]!.split('|').map((p) => p.trim());
        if (parts.length < 6) {
          setParseErr(`Line ${i + 1}: expected "Question | Opt A | Opt B | Opt C | Opt D | A/B/C/D | Optional solution".`);
          return;
        }
        const key = parts[5]!.toUpperCase();
        const idx = ['A', '1'].includes(key) ? 0 : ['B', '2'].includes(key) ? 1 : ['C', '3'].includes(key) ? 2 : ['D', '4'].includes(key) ? 3 : -1;
        if (idx < 0) {
          setParseErr(`Line ${i + 1}: answer column must be A, B, C, D or 1-4.`);
          return;
        }
        parsed.push({
          subject,
          topic,
          level: 2,
          text: parts[0]!,
          options: [parts[1]!, parts[2]!, parts[3]!, parts[4]!],
          answer: idx,
          solution: parts[6] ?? '',
        });
      }
    }
    if (!parsed.length) return setParseErr(mode === 'csv' ? 'Upload a CSV file first.' : 'Paste at least one question line.');
    void save.run(async () => {
      await api.post(on('/teach/question-bank'), { questions: parsed });
      toast.success(`Imported ${parsed.length} questions.`);
      setRaw('');
      setCsvRows([]);
      setCsvName(null);
      onSaved();
    });
  };

  return (
    <Modal open={open} onClose={onClose} title="Bulk upload questions (CSV / Excel or paste)">
      <form onSubmit={submit} className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setMode('csv')}
              className={cn('rounded-lg border px-3 py-1.5 text-[12.5px] font-semibold', mode === 'csv' ? 'border-accent bg-accent text-accent-on' : 'border-border bg-primary text-calm hover:text-white')}
            >
              CSV / Excel file
            </button>
            <button
              type="button"
              onClick={() => setMode('paste')}
              className={cn('rounded-lg border px-3 py-1.5 text-[12.5px] font-semibold', mode === 'paste' ? 'border-accent bg-accent text-accent-on' : 'border-border bg-primary text-calm hover:text-white')}
            >
              Quick pipe paste
            </button>
          </div>
          <button type="button" onClick={downloadTemplate} className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent hover:underline">
            <Download size={13} />
            CSV template
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Default subject">
            <Select value={subject} onChange={(e) => setSubject(e.target.value as BankSubject)}>
              {SUBJECTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
          </Field>
          <Field label="Default topic tag (optional)">
            <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Kinematics" />
          </Field>
        </div>

        {mode === 'csv' ? (
          <div className="space-y-2.5">
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-border-strong bg-primary/50 px-4 py-4 text-[13.5px] text-calm hover:border-white/40 hover:text-white">
              <span className="flex items-center gap-2 truncate">
                <FileSpreadsheet size={16} />
                {csvName ? `${csvName} (${csvRows.length} ready)` : 'Choose .csv file (export from Excel / Sheets)'}
              </span>
              <input type="file" accept=".csv,text/csv" onChange={onCsvFile} className="sr-only" />
            </label>
            {csvRows.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded-xl border border-border bg-primary/40 p-3 text-[12px]">
                <p className="mb-1.5 font-semibold text-white">Preview ({csvRows.length} questions ready):</p>
                <ul className="space-y-1 text-calm">
                  {csvRows.slice(0, 5).map((q, i) => (
                    <li key={i} className="truncate">
                      <span className="text-calm-faint">{i + 1}. [{q.subject}]</span> <MathText text={q.text} />
                    </li>
                  ))}
                  {csvRows.length > 5 && <li className="text-calm-faint">...and {csvRows.length - 5} more</li>}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <Field label="One question per line: Question | A | B | C | D | Right (A-D) | Solution">
            <Textarea
              rows={7}
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              placeholder={'SI unit of pressure is? | Newton | Pascal | Joule | Watt | B | Pressure is force per unit area ($N/m^2 = Pa$).'}
            />
          </Field>
        )}

        <Wrong>{parseErr ?? save.problem}</Wrong>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.busy}>Import {mode === 'csv' && csvRows.length ? `${csvRows.length} ` : ''}questions</Button>
        </div>
      </form>
    </Modal>
  );
}
