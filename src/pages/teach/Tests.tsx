/** Teacher written tests: create & conduct custom tests + IMU-CET class analytics. */
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AlertTriangle, BarChart3, Brain, Check, Clock, FilePenLine, PenLine, Play, Plus, Search, ShieldCheck, Square, Trash2, Users } from 'lucide-react';
import { SUBJECT_NAME, SUBJECTS, type Subject } from '../../../shared/cet/papers';
import type { CustomTestQuestion, CustomTestStatus, PoolQuestionItem, TeachCet, TeachPrepOverview, TeacherTestSummary } from '../../../shared/views';
import { api, words } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { LinkButton, PageTitle, Quiet, Section, Stale, Wrong, day, pending, plural, tableHead } from '../../components/parts';
import { ArtIcon, IconTile, KpiCard, Pill, RadialRing, SUBJECT_META, SegmentedBar } from '../../components/visual';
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

type Tab = 'custom' | 'cet' | 'prep';

export default function Tests() {
  const { on } = useInstitute();
  const [params, setParams] = useSearchParams();
  const [batch, setBatch] = useState('');
  const [creating, setCreating] = useState(false);
  const batches = useBatches();
  const cet = useApi<TeachCet>(on(`/teach/cet${batch ? `?batch=${batch}` : ''}`));
  const custom = useApi<{ tests: TeacherTestSummary[] }>(on(`/teach/custom-tests${batch ? `?batch=${batch}` : ''}`));
  const prep = useApi<TeachPrepOverview>(on(`/teach/prep/overview${batch ? `?batch=${batch}` : ''}`));
  const explicitTab = params.get('tab') as Tab | null;
  const tab: Tab = explicitTab === 'custom' || explicitTab === 'cet' || explicitTab === 'prep'
    ? explicitTab
    : custom.data && custom.data.tests.length === 0 && cet.data && cet.data.students.some((s) => s.papers.length > 0 || s.met > 0)
      ? 'cet'
      : 'custom';
  const setTab = (next: Tab) => {
    const p = new URLSearchParams(params);
    p.set('tab', next);
    setParams(p, { replace: true });
  };

  return (
    <Shell width="wide" title="Tests">
      <PageTitle
        note="Create and conduct timed tests for your batches, and track IMU-CET written test performance."
        actions={
          <div className="flex flex-wrap gap-2">
            {(batches.data?.batches.length ?? 0) > 1 && (
              <BatchSelect aria-label="Which batch" none="All batches" batches={batches.data?.batches} value={batch} onChange={(e) => setBatch(e.target.value)} />
            )}
            <LinkButton variant="secondary" to={on('/teach/curriculum')}>Question bank</LinkButton>
            <Button leftIcon={<Plus size={15} />} onClick={() => setCreating(true)}>Create test</Button>
          </div>
        }
      >
        Tests
      </PageTitle>

      <div className="mt-5 flex flex-wrap gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setTab('custom')}
          className={cn(
            'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-[13.5px] font-semibold transition-colors',
            tab === 'custom' ? 'border-accent bg-accent text-accent-on' : 'border-border bg-surface text-calm hover:border-border-strong hover:text-white',
          )}
        >
          <FilePenLine size={15} aria-hidden />
          Conducted tests
          <span className={cn('tnum rounded-full px-1.5 py-0.5 text-[11px]', tab === 'custom' ? 'bg-black/20 text-accent-on' : 'bg-primary text-calm')}>
            {custom.data?.tests.length ?? 0}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setTab('cet')}
          className={cn(
            'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-[13.5px] font-semibold transition-colors',
            tab === 'cet' ? 'border-accent bg-accent text-accent-on' : 'border-border bg-surface text-calm hover:border-border-strong hover:text-white',
          )}
        >
          <BarChart3 size={15} aria-hidden />
          IMU-CET analytics
        </button>
        <button
          type="button"
          onClick={() => setTab('prep')}
          className={cn(
            'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-[13.5px] font-semibold transition-colors',
            tab === 'prep' ? 'border-accent bg-accent text-accent-on' : 'border-border bg-surface text-calm hover:border-border-strong hover:text-white',
          )}
        >
          <Brain size={15} aria-hidden />
          16PF &amp; Essays
          {prep.data && (prep.data.psychometric.length + prep.data.essays.length) > 0 && (
            <span className={cn('tnum rounded-full px-1.5 py-0.5 text-[11px]', tab === 'prep' ? 'bg-black/20 text-accent-on' : 'bg-primary text-calm')}>
              {prep.data.psychometric.length + prep.data.essays.length}
            </span>
          )}
        </button>
      </div>

      {tab === 'custom' ? (
        pending(custom) ?? (
          <CustomTestsList
            tests={custom.data!.tests}
            onCreate={() => setCreating(true)}
            onChanged={() => void custom.reload()}
          />
        )
      ) : tab === 'cet' ? (
        pending(cet) ?? <CetContent d={cet.data!} />
      ) : (
        pending(prep) ?? <PrepContent d={prep.data!} />
      )}

      <CreateTestModal
        open={creating}
        batches={batches.data?.batches ?? []}
        onClose={() => setCreating(false)}
        onCreated={() => { setCreating(false); setTab('custom'); void custom.reload(); }}
      />
      <Stale problem={tab === 'custom' ? (custom.data ? custom.problem : null) : tab === 'cet' ? (cet.data ? cet.problem : null) : (prep.data ? prep.problem : null)} />
    </Shell>
  );
}

function CustomTestsList({ tests, onCreate, onChanged }: { tests: TeacherTestSummary[]; onCreate: () => void; onChanged: () => void }) {
  const { on } = useInstitute();
  const ask = useConfirm();
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  const setStatus = async (t: TeacherTestSummary, status: CustomTestStatus) => {
    setBusyId(t.id);
    try {
      await api.patch(on(`/teach/custom-tests/${t.id}`), { status });
      toast.success(status === 'live' ? `"${t.title}" is now live for students.` : `"${t.title}" closed.`);
      onChanged();
    } catch (err) {
      toast.error(words(err));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (t: TeacherTestSummary) => {
    const ok = await ask({ title: `Delete "${t.title}"?`, body: 'All student attempts and scores for this test will also be deleted.', action: 'Delete', cancel: 'Keep' });
    if (!ok) return;
    setBusyId(t.id);
    try {
      await api.delete(on(`/teach/custom-tests/${t.id}`));
      toast.success('Test deleted.');
      onChanged();
    } catch (err) {
      toast.error(words(err));
    } finally {
      setBusyId(null);
    }
  };

  if (!tests.length) {
    return (
      <div className="art-stage mt-6 rounded-[18px] border border-dashed p-10 text-center">
        <ArtIcon kind="bank" size="xl" className="mx-auto" />
        <h2 className="mt-3 text-[16px] font-semibold text-white">No custom tests yet</h2>
        <p className="mx-auto mt-1 max-w-[44ch] text-[13.5px] text-calm">Build a test by auto-drawing IMU-CET questions, picking from your question bank, or writing custom MCQs, then publish it live.</p>
        <Button className="mt-4" leftIcon={<Plus size={15} />} onClick={onCreate}>Create your first test</Button>
      </div>
    );
  }

  return (
    <div className="mt-5 grid gap-3 sm:grid-cols-2">
      {tests.map((t) => (
        <div
          key={t.id}
          className={cn(
            'flex flex-col rounded-[16px] border bg-surface p-4 shadow-[var(--lift)]',
            t.status === 'live' ? 'border-[rgb(var(--edge-emerald))]' : 'border-border',
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <IconTile art="bank" size="md" />
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {t.status === 'live' ? <Pill tone="emerald">Live</Pill> : t.status === 'draft' ? <Pill tone="amber">Draft</Pill> : <Pill tone="slate">Closed</Pill>}
                <Pill tone="slate" icon={Clock} className="tnum">{t.minutes}m</Pill>
                <Pill tone="blue" className="tnum">{t.questionCount} Qs</Pill>
                {t.batchName && <Pill tone="slate">{t.batchName}</Pill>}
              </div>
            </div>
            {t.avgPercent !== null && (
              <RadialRing value={t.avgPercent} max={100} size={44} stroke={4.5} tone={t.avgPercent >= 70 ? 'emerald' : t.avgPercent >= 45 ? 'blue' : 'amber'} center={`${t.avgPercent}%`} label="Average score" />
            )}
          </div>

          <Link to={on(`/teach/tests/custom/${t.id}`)} className="mt-2.5 block text-[16px] font-semibold text-white hover:underline">
            {t.title}
          </Link>
          {t.description && <p className="mt-1 line-clamp-2 text-[13px] text-calm">{t.description}</p>}

          <div className="tnum mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-calm">
            <span className="inline-flex items-center gap-1"><Users size={13} aria-hidden /> {t.submitted}/{t.attempts} submitted</span>
            <span>{t.wrong > 0 ? `-${t.wrong} negative` : 'No negative'}</span>
            {t.dueOn && <span>Due {day(t.dueOn)}</span>}
          </div>

          <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
            <LinkButton size="sm" variant="secondary" to={on(`/teach/tests/custom/${t.id}`)}>Results</LinkButton>
            {t.status !== 'live' ? (
              <Button size="sm" leftIcon={<Play size={13} />} loading={busyId === t.id} onClick={() => void setStatus(t, 'live')}>
                {t.status === 'draft' ? 'Go live' : 'Reopen'}
              </Button>
            ) : (
              <Button size="sm" variant="secondary" leftIcon={<Square size={12} />} loading={busyId === t.id} onClick={() => void setStatus(t, 'closed')}>
                Close
              </Button>
            )}
            <button
              type="button"
              onClick={() => void remove(t)}
              disabled={busyId === t.id}
              className="ml-auto rounded-lg p-1.5 text-calm hover:bg-primary hover:text-warning"
              aria-label={`Delete ${t.title}`}
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function CreateTestModal({ open, batches, onClose, onCreated }: { open: boolean; batches: Array<{ id: string; name: string }>; onClose: () => void; onCreated: () => void }) {
  const { on } = useInstitute();
  const toast = useToast();
  const save = useAction();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [batchId, setBatchId] = useState('');
  const [minutes, setMinutes] = useState(30);
  const [wrong, setWrong] = useState('0.25');
  const [dueOn, setDueOn] = useState('');
  const [publishNow, setPublishNow] = useState(true);
  const [proctored, setProctored] = useState(true);

  // Question builder state
  const [mode, setMode] = useState<'auto' | 'pool' | 'write'>('auto');
  const [autoCounts, setAutoCounts] = useState<Record<Subject, number>>({ physics: 5, maths: 5, chemistry: 0, english: 5, gk: 5, aptitude: 0 });
  const [selected, setSelected] = useState<CustomTestQuestion[]>([]);

  // Pool browser
  const [poolSubj, setPoolSubj] = useState('');
  const [poolSearch, setPoolSearch] = useState('');
  const pool = useApi<{ questions: PoolQuestionItem[] }>(
    open && mode === 'pool' ? on(`/teach/custom-tests/pool?subject=${encodeURIComponent(poolSubj)}&search=${encodeURIComponent(poolSearch)}&limit=60`) : null,
  );

  // Inline custom question form
  const [qText, setQText] = useState('');
  const [qOpts, setQOpts] = useState<[string, string, string, string]>(['', '', '', '']);
  const [qAns, setQAns] = useState(0);
  const [qSubj, setQSubj] = useState('maritime');
  const [qSol, setQSol] = useState('');

  const autoTotal = Object.values(autoCounts).reduce((a, b) => a + b, 0);
  const totalQuestions = selected.length + autoTotal;

  const togglePool = (p: PoolQuestionItem) => {
    setSelected((prev) => {
      if (prev.some((x) => x.sourceId === p.id)) return prev.filter((x) => x.sourceId !== p.id);
      return [...prev, { id: `pick-${p.id}`, text: p.text, options: p.options, answer: p.answer, solution: p.solution, subject: p.subject, topic: p.topic, sourceId: p.id }];
    });
  };

  const addInline = () => {
    if (!qText.trim() || qOpts.some((o) => !o.trim())) return;
    setSelected((prev) => [
      ...prev,
      {
        id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        text: qText.trim(),
        options: qOpts.map((o) => o.trim()) as [string, string, string, string],
        answer: qAns as 0 | 1 | 2 | 3,
        solution: qSol.trim(),
        subject: qSubj,
      },
    ]);
    setQText('');
    setQOpts(['', '', '', '']);
    setQSol('');
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save.run(async () => {
      await api.post(on('/teach/custom-tests'), {
        title,
        description,
        batchId: batchId || null,
        minutes,
        wrong: Number(wrong),
        status: publishNow ? 'live' : 'draft',
        dueOn: dueOn || null,
        proctored,
        questions: selected,
        autoDraw: autoTotal > 0 ? autoCounts : undefined,
      });
      toast.success(publishNow ? 'Test created and published live!' : 'Draft test saved.');
      setTitle('');
      setDescription('');
      setSelected([]);
      onCreated();
    });
  };

  return (
    <Modal open={open} onClose={onClose} title="Create & conduct test">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Test title">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Week 4 IMU-CET Mock & Maritime Quiz" required maxLength={180} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Duration (min)">
            <Input type="number" min={5} max={240} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} required />
          </Field>
          <Field label="Negative marking">
            <Select value={wrong} onChange={(e) => setWrong(e.target.value)}>
              <option value="0">None (0)</option>
              <option value="0.25">-0.25 (IMU-CET)</option>
              <option value="0.5">-0.50</option>
              <option value="1">-1.00</option>
            </Select>
          </Field>
          <Field label="Due date (optional)">
            <Input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {batches.length > 0 && (
            <Field label="Target batch">
              <BatchSelect batches={batches as never} none="All batches" value={batchId} onChange={(e) => setBatchId(e.target.value)} />
            </Field>
          )}
          <Field label="Notes (optional)">
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Instructions for students..." />
          </Field>
        </div>

        {/* Question source tabs */}
        <div className="rounded-xl border border-border bg-primary/40 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5">
              {([
                { id: 'auto', label: `Auto-draw (${autoTotal})` },
                { id: 'pool', label: `Pick from bank` },
                { id: 'write', label: `Write MCQ` },
              ] as const).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={cn(
                    'rounded-lg border px-2.5 py-1 text-[12px] font-semibold transition-colors',
                    mode === m.id ? 'border-accent bg-accent text-accent-on' : 'border-border bg-surface text-calm hover:text-white',
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <Pill tone="emerald" className="tnum">{totalQuestions} Qs total</Pill>
          </div>

          {mode === 'auto' && (
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {SUBJECTS.map((s) => (
                <label key={s} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-2.5 py-2 text-[12.5px]">
                  <span className="truncate text-white">{SUBJECT_NAME[s]}</span>
                  <input
                    type="number"
                    min={0}
                    max={40}
                    value={autoCounts[s]}
                    onChange={(e) => setAutoCounts((p) => ({ ...p, [s]: Math.max(0, Math.min(40, Number(e.target.value) || 0)) }))}
                    className="tnum w-14 rounded border border-border bg-primary px-1.5 py-0.5 text-right text-[13px] text-white"
                  />
                </label>
              ))}
            </div>
          )}

          {mode === 'pool' && (
            <div className="mt-3 space-y-2.5">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-calm" />
                  <Input value={poolSearch} onChange={(e) => setPoolSearch(e.target.value)} placeholder="Search questions..." className="pl-8 text-[13px]" />
                </div>
                <Select value={poolSubj} onChange={(e) => setPoolSubj(e.target.value)} className="w-36 text-[13px]">
                  <option value="">All subjects</option>
                  {SUBJECTS.map((s) => <option key={s} value={s}>{SUBJECT_NAME[s]}</option>)}
                  <option value="maritime">Maritime</option>
                  <option value="general">General</option>
                </Select>
              </div>
              <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                {(pool.data?.questions ?? []).map((q) => {
                  const picked = selected.some((x) => x.sourceId === q.id);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => togglePool(q)}
                      className={cn(
                        'flex w-full items-start gap-2.5 rounded-lg border p-2.5 text-left text-[12.5px] transition-colors',
                        picked ? 'border-[rgb(var(--edge-emerald))] bg-[rgb(var(--tint-emerald))]/40 text-white' : 'border-border bg-surface text-calm hover:border-border-strong hover:text-white',
                      )}
                    >
                      <span className={cn('mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border', picked ? 'border-accent bg-accent text-accent-on' : 'border-border-strong')}>
                        {picked && <Check size={11} strokeWidth={3} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-white line-clamp-2">{q.text}</span>
                        <span className="mt-0.5 block text-[11px] text-calm">{q.source === 'institute' ? 'Institute bank' : 'IMU-CET'} · {q.subject}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {mode === 'write' && (
            <div className="mt-3 space-y-2.5">
              <Textarea rows={2} value={qText} onChange={(e) => setQText(e.target.value)} placeholder="Write your question..." />
              <div className="grid gap-2 sm:grid-cols-2">
                {qOpts.map((v, i) => (
                  <Input
                    key={i}
                    value={v}
                    placeholder={`Option ${String.fromCharCode(65 + i)}`}
                    onChange={(e) => setQOpts((p) => p.map((x, idx) => (idx === i ? e.target.value : x)) as [string, string, string, string])}
                  />
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select value={String(qAns)} onChange={(e) => setQAns(Number(e.target.value))} className="w-32">
                  <option value="0">Right: A</option>
                  <option value="1">Right: B</option>
                  <option value="2">Right: C</option>
                  <option value="3">Right: D</option>
                </Select>
                <Input value={qSubj} onChange={(e) => setQSubj(e.target.value)} placeholder="Subject" className="w-28" />
                <Input value={qSol} onChange={(e) => setQSol(e.target.value)} placeholder="Solution (optional)" className="min-w-[140px] flex-1" />
                <Button type="button" size="sm" variant="secondary" disabled={!qText.trim() || qOpts.some((o) => !o.trim())} onClick={addInline}>
                  Add to test
                </Button>
              </div>
            </div>
          )}

          {selected.length > 0 && (
            <div className="mt-3 border-t border-border pt-2.5">
              <div className="mb-1.5 flex items-center justify-between text-[12px] text-calm">
                <span>Picked / custom questions ({selected.length})</span>
                <button type="button" onClick={() => setSelected([])} className="hover:text-white">Clear</button>
              </div>
              <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                {selected.map((q, i) => (
                  <span key={q.id} className="inline-flex max-w-[240px] items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 text-[11.5px] text-white">
                    <span className="truncate">{i + 1}. {q.text}</span>
                    <button type="button" onClick={() => setSelected((p) => p.filter((x) => x.id !== q.id))} className="text-calm hover:text-white">×</button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <label className="flex items-center gap-2 text-[13.5px] text-white">
            <input type="checkbox" checked={publishNow} onChange={(e) => setPublishNow(e.target.checked)} className="h-4 w-4 accent-white" />
            Publish live immediately so students can take it now
          </label>
          <label className="flex items-center gap-2 text-[13.5px] text-calm">
            <input type="checkbox" checked={proctored} onChange={(e) => setProctored(e.target.checked)} className="h-4 w-4 accent-white" />
            Track CBT fair-play telemetry (tab switches, focus loss &amp; fullscreen exits)
          </label>
        </div>

        <Wrong>{save.problem}</Wrong>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.busy} disabled={totalQuestions === 0}>
            {publishNow ? 'Create & go live' : 'Save draft'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function CetContent({ d }: { d: TeachCet }) {
  const { on } = useInstitute();
  const [subject, setSubject] = useState('');
  const [order, setOrder] = useState<'name' | 'low'>('name');
  const papers = d.students.map((s) => s.papers.filter((p) => p.kind === 'paper' && p.percent !== null && p.answered * 4 >= p.size));
  const latest = papers.flatMap((p) => (p[0] ? [p[0].percent!] : []));
  const avgLatest = latest.length ? Math.round(latest.reduce((a, b) => a + b, 0) / latest.length) : null;
  const practised = d.students.filter((s) => s.met > 0).length;
  const enough = Math.min(3, Math.max(1, Math.ceil(d.students.length / 4)));
  const topics = d.topics.filter((t) => t.percent !== null && t.students >= enough && (!subject || t.subject === subject)).sort((a, b) => a.percent! - b.percent!).slice(0, 8);
  const subjectBreakdown = SUBJECTS.map((id) => {
    const own = d.topics.filter((t) => t.subject === id);
    const right = own.reduce((s, t) => s + t.right, 0);
    const wrong = own.reduce((s, t) => s + t.wrong, 0);
    const total = right + wrong;
    return { id, name: SUBJECT_NAME[id], total, percent: total > 0 ? Math.round((right / total) * 100) : null };
  });
  const students = useMemo(() => (order === 'name' ? d.students : [...d.students].sort((a, b) => (a.share ?? 101) - (b.share ?? 101))), [d.students, order]);
  if (!d.students.length) return <Quiet className="mt-8">Nobody is here yet. Students appear once they have joined.</Quiet>;
  return (
    <>
      <div className="settle settle-1 mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          label="Taken a full paper"
          value={<span>{latest.length}<span className="ml-1 text-[16px] font-semibold text-calm-faint">/ {d.students.length}</span></span>}
          badge="Participation"
          tone="blue"
          progress={{ value: latest.length, max: Math.max(1, d.students.length), caption: `${Math.round((latest.length / Math.max(1, d.students.length)) * 100)}% of students` }}
        />
        <KpiCard
          label="Latest paper average"
          value={avgLatest === null ? '—' : `${avgLatest}%`}
          badge="IMU-CET"
          tone={avgLatest !== null && avgLatest >= 65 ? 'emerald' : 'violet'}
          note="After negative marking"
          progress={avgLatest !== null ? { value: avgLatest, max: 100, caption: 'Target 65%+' } : undefined}
        />
        <KpiCard
          label="Practising topics"
          value={practised}
          badge={`of ${d.students.length}`}
          tone="cyan"
          note="Students with topic drills"
        />
        <KpiCard
          label="Most-missed Qs"
          value={d.missed.length}
          badge="Class gaps"
          tone={d.missed.length > 0 ? 'amber' : 'emerald'}
          note="Questions ≥ 50% got wrong"
        />
      </div>

      {subjectBreakdown.some((s) => s.total > 0) && (
        <Section title="By subject" note="Click a subject to filter the weak topics below.">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {subjectBreakdown.map((s) => {
              const active = subject === s.id;
              const meta = SUBJECT_META[s.id];
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSubject(active ? '' : s.id)}
                  className={cn(
                    'rounded-[14px] border bg-surface p-4 text-left shadow-[var(--lift)] transition-colors',
                    active ? 'border-accent ring-1 ring-accent/40' : 'border-border hover:border-border-strong',
                  )}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[14.5px] font-semibold text-white">{s.name}</span>
                    <span className="tnum text-[15px] font-bold text-white">{s.percent === null ? '—' : `${s.percent}%`}</span>
                  </div>
                  <div className="mt-2.5">
                    <SegmentedBar value={s.percent ?? 0} max={100} segments={8} tone={s.percent !== null && s.percent < 50 ? 'amber' : meta.tone} label={s.name} />
                  </div>
                  <p className="tnum mt-1.5 text-[12px] text-calm-faint">{s.total > 0 ? `${s.total.toLocaleString('en-IN')} answers` : 'Not tried yet'}</p>
                </button>
              );
            })}
          </div>
        </Section>
      )}

      <Section
        title="What the class gets wrong"
        note="Share of right answers on each topic, lowest first."
        action={<Select aria-label="Which subject" value={subject} onChange={(e) => setSubject(e.target.value)}><option value="">All subjects</option>{SUBJECTS.map((s) => <option key={s} value={s}>{SUBJECT_NAME[s]}</option>)}</Select>}
      >
        <div className="rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)]">
          {topics.length ? (
            <ul className="divide-y divide-border">
              {topics.map((t) => (
                <li key={t.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-[14.5px]">
                    <span><span className="font-medium text-white">{t.name}</span><span className="text-[13px] text-calm"> · {SUBJECT_NAME[t.subject]}</span></span>
                    <span className="tnum text-[13px] text-calm">{t.weak > 0 ? `${t.weak} of ${plural(t.students, 'student')} weak` : `${plural(t.students, 'student')} tried it`}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <SegmentedBar value={t.percent ?? 0} max={100} segments={10} tone={t.percent !== null && t.percent < 50 ? 'amber' : 'blue'} label={`Right answers on ${t.name}`} className="flex-1" />
                    <span className="tnum w-11 text-right text-[13px] font-semibold text-white">{t.percent}%</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : <Quiet>Nothing to compare yet. A topic appears when {plural(enough, 'student has', 'students have')} answered on it.</Quiet>}
        </div>
      </Section>

      {d.missed.length > 0 && (
        <Section title="Questions most of them miss">
          <div className="rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
            <ul className="divide-y divide-border">
              {d.missed.map((q) => (
                <li key={q.id} className="px-4 py-3.5">
                  <p className="max-w-[74ch] whitespace-pre-line text-[14.5px] leading-[1.55] text-white">{q.text}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] text-calm">
                    <span>Right answer: <strong className="font-medium text-white">{q.right}</strong></span>
                    <Pill tone="amber" className="tnum">{q.wrong} of {q.tried} missed</Pill>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </Section>
      )}

      <Section title="Each student" action={<Select aria-label="Order" value={order} onChange={(e) => setOrder(e.target.value as typeof order)}><option value="name">By name</option><option value="low">Lowest first</option></Select>}>
        <div className="overflow-hidden rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[340px] text-[14px]">
              <thead><tr className={cn(tableHead, 'bg-primary/40')}><th className="py-3 pl-4 pr-4 font-medium">Student</th><th className="py-3 pr-4 font-medium">Latest paper</th><th className="hidden py-3 pr-4 text-right font-medium sm:table-cell">Papers</th><th className="py-3 pr-4 text-right font-medium">Right, all topics</th><th className="hidden py-3 pr-4 font-medium lg:table-cell">Weak topics</th></tr></thead>
              <tbody className="divide-y divide-border">
                {students.map((s) => {
                  const own = papers[d.students.indexOf(s)]!;
                  return (
                    <tr key={s.id} className="align-top transition-colors hover:bg-primary/50">
                      <th scope="row" className="py-3 pl-4 pr-4 text-left text-[14.5px] font-semibold text-white"><Link to={on(`/teach/students/${s.id}`)} className="underline-offset-4 hover:underline">{s.name}</Link></th>
                      <td className="py-3 pr-4">{own[0] ? <Link to={on(`/teach/tests/${own[0].id}`)} className="tnum font-semibold text-white underline-offset-4 hover:underline">{own[0].percent}%<span className="block text-[12.5px] font-normal text-calm">{own[0].name} · {day(own[0].date)}</span></Link> : <span className="text-calm-faint">—</span>}</td>
                      <td className="tnum hidden py-3 pr-4 text-right sm:table-cell">{own.length}</td>
                      <td className="tnum py-3 pr-4 text-right">{s.share === null ? <span className="text-calm-faint">—</span> : <><span className="font-semibold text-white">{s.share}%</span><span className="block text-[12px] text-calm">of {s.met}</span></>}</td>
                      <td className="hidden max-w-[300px] py-3 pr-4 text-[13px] text-calm lg:table-cell">{s.weak.length ? s.weak.join(', ') : <span className="text-calm-faint">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </Section>
    </>
  );
}

function PrepContent({ d }: { d: TeachPrepOverview }) {
  const { on } = useInstitute();
  const hasAny = d.psychometric.length > 0 || d.essays.length > 0;
  const flagged16pf = d.psychometric.filter((p) => p.desirabilityFlag || (p.consistency !== null && p.consistency < 65)).length;
  const avgEssayScore = d.essays.length ? Math.round(d.essays.reduce((s, e) => s + e.score, 0) / d.essays.length) : null;
  const pastedEssays = d.essays.filter((e) => e.pasted).length;
  return (
    <>
      <div className="settle settle-1 mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Psychometric runs" value={d.psychometric.length} badge="16PF & SJT" tone="violet" note="Completed assessments" />
        <KpiCard
          label="Flagged 16PF"
          value={flagged16pf}
          badge="Validity"
          tone={flagged16pf > 0 ? 'amber' : 'emerald'}
          note="Low consistency or faking-good"
        />
        <KpiCard label="Essays submitted" value={d.essays.length} badge="300-word" tone="emerald" note="AI & rubric graded" />
        <KpiCard
          label="Essay average"
          value={avgEssayScore === null ? '—' : `${avgEssayScore}%`}
          badge="Writing"
          tone={avgEssayScore !== null && avgEssayScore >= 70 ? 'emerald' : 'blue'}
          note={pastedEssays > 0 ? `${pastedEssays} with paste alert` : 'No paste flags'}
        />
      </div>

      {!hasAny ? (
        <div className="mt-6 rounded-[16px] border border-dashed border-border bg-surface p-8 text-center">
          <IconTile icon={Brain} tone="violet" size="lg" className="mx-auto" />
          <h2 className="mt-3 text-[16px] font-semibold text-white">No psychometric or essay attempts yet</h2>
          <p className="mx-auto mt-1 max-w-[48ch] text-[13.5px] text-calm">
            Students can take the 16PF maritime personality check, Shipboard SJT, and timed 300-word sponsorship essays from their Written test tab.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Section className="mt-0" title="Recent 16PF & SJT runs" note="Watch for consistency or faking-good flags before Anglo-Eastern or SIMS screening.">
            <div className="rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
              {d.psychometric.length > 0 ? (
                <ul className="divide-y divide-border">
                  {d.psychometric.map((p) => {
                    const flagged = p.desirabilityFlag || (p.consistency !== null && p.consistency < 65);
                    return (
                      <li key={p.id} className="flex items-start justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {p.memberId ? (
                              <Link to={on(`/teach/students/${p.memberId}`)} className="text-[14px] font-semibold text-white underline-offset-4 hover:underline">{p.studentName}</Link>
                            ) : (
                              <span className="text-[14px] font-semibold text-white">{p.studentName}</span>
                            )}
                            <Pill tone={p.kind === '16pf' ? 'violet' : 'cyan'}>{p.kind === '16pf' ? '16PF' : 'SJT'}</Pill>
                            {flagged && <Pill tone="amber" icon={AlertTriangle}>Check validity</Pill>}
                          </div>
                          <p className="mt-0.5 text-[12.5px] text-calm">{p.summary}</p>
                          <p className="mt-0.5 text-[11.5px] text-calm-faint">{day(p.createdAt)}</p>
                        </div>
                        <span className="tnum shrink-0 text-[15px] font-bold text-white">{p.overall}%</span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="p-5"><Quiet>No psychometric attempts yet.</Quiet></div>
              )}
            </div>
          </Section>

          <Section className="mt-0" title="Recent 300-word essays" note="AI-graded on maritime authenticity, structure, grammar, and word target.">
            <div className="rounded-[16px] border border-border bg-surface shadow-[var(--lift)]">
              {d.essays.length > 0 ? (
                <ul className="divide-y divide-border">
                  {d.essays.map((e) => (
                    <li key={e.id} className="flex items-start justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {e.memberId ? (
                            <Link to={on(`/teach/students/${e.memberId}`)} className="text-[14px] font-semibold text-white underline-offset-4 hover:underline">{e.studentName}</Link>
                          ) : (
                            <span className="text-[14px] font-semibold text-white">{e.studentName}</span>
                          )}
                          <Pill tone="slate" icon={PenLine} className="tnum">{e.wordCount}w</Pill>
                          {e.pasted ? (
                            <Pill tone="amber" icon={AlertTriangle}>Pasted</Pill>
                          ) : (
                            <Pill tone="emerald" icon={ShieldCheck}>Typed</Pill>
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[12.5px] text-calm">{e.promptTitle}</p>
                        <p className="mt-0.5 text-[11.5px] text-calm-faint">{day(e.createdAt)}</p>
                      </div>
                      <span className="tnum shrink-0 text-[15px] font-bold text-white">{e.score}%</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="p-5"><Quiet>No essay submissions yet.</Quiet></div>
              )}
            </div>
          </Section>
        </div>
      )}
    </>
  );
}
