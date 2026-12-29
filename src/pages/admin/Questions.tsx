/**
 * The question bank. Nothing reaches a student until a person has approved it,
 * so this page is built for reading many questions quickly: one topic at a
 * time, the marking points in view, and the decision one press away.
 */
import { useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Check, Pencil, Search, X } from 'lucide-react';
import { companyById } from '../../../shared/companies';
import { FORM_FIELDS, showBlanks } from '../../../shared/form';
import type { BankView, ReviewStatus, VersionsView } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { LinkButton, Loading, PageTitle, Problem, Quiet, ROUND, Rows, Stale, Wrong, day, moment, pending, plural, sentence } from '../../components/parts';
import { Badge, Button, Input, Modal, Select, Textarea, useConfirm, useToast } from '../../components/ui';
import { cn } from '../../lib/cn';

type Question = BankView['questions'][number];
const STATUSES: Array<{ id: ReviewStatus; label: string }> = [{ id: 'draft', label: 'To check' }, { id: 'approved', label: 'Approved' }, { id: 'rejected', label: 'Rejected' }];
const LEVEL = ['', 'Recall', 'Explain', 'Apply'];
const SOURCE: Record<string, string> = { ai: 'drafted by AI', person: 'written by hand', starter: 'from the starting set', reported: 'asked in a real interview' };

export default function Questions() {
  const bank = useApi<BankView>('/admin/questions');
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState('');
  const [open, setOpen] = useState<'add' | Question | null>(null);
  const go = useAction();
  const ask = useConfirm();
  const toast = useToast();
  const status = (params.get('show') ?? 'draft') as ReviewStatus;
  const topic = params.get('topic') ?? '';
  const put = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const all = bank.data?.questions;
  const topics = bank.data?.topics ?? [];
  const waiting = useMemo(() => {
    const n = new Map<string, number>();
    for (const q of all ?? []) if (q.status === status) n.set(q.topicId, (n.get(q.topicId) ?? 0) + 1);
    return n;
  }, [all, status]);
  const shown = useMemo(() => {
    const q = text.trim().toLowerCase();
    return (all ?? []).filter((x) => x.status === status && (!topic || x.topicId === topic) && (!q || `${showBlanks(x.text)} ${x.key}`.toLowerCase().includes(q)));
  }, [all, status, topic, text]);
  const count = (s: ReviewStatus) => (all ?? []).filter((q) => q.status === s && (!topic || q.topicId === topic)).length;
  const topicOf = new Map(topics.map((t) => [t.id, t]));

  const decide = (items: Question[], to: ReviewStatus) => go.run(async () => {
    const r = await api.post<{ saved: number; skipped: number }>('/admin/questions/decide', { status: to, items: items.map((q) => ({ id: q.id, version: q.version })) });
    if (items.length === 1 && r.saved === 1) bank.set((b) => ({ ...b, questions: b.questions.map((q) => (q.id === items[0]!.id ? { ...q, status: to } : q)) }));
    else await bank.reload();
    if (r.skipped) toast.warning(`${plural(r.skipped, 'question was', 'questions were')} left as they are: changed since you loaded this page, or without marking points.`);
    else if (items.length > 1) toast.success(`${plural(r.saved, 'question')} ${to === 'draft' ? 'sent back' : to}.`);
  });
  const draft = () => go.run(async () => {
    const r = await api.post<{ added: number }>('/admin/questions/draft', { topicId: topic });
    await bank.reload();
    put('show', '');
    if (r.added) toast.success(`${plural(r.added, 'draft')} added. Read each one before you approve it.`);
    else toast.info('Nothing new came back. Try once more.');
  });

  return (
    <Shell width="wide" title="Questions">
      <PageTitle note="Students are asked only approved questions, and marked against the marking points you see here." actions={<><LinkButton variant="ghost" to="/admin/reported">Reported by students</LinkButton><Button variant="secondary" onClick={() => setOpen('add')}>Write a question</Button></>}>Questions</PageTitle>
      {pending(bank) ?? (
        <>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-border p-0.5" role="group" aria-label="Show">
              {STATUSES.map((s) => (
                <button key={s.id} type="button" aria-pressed={status === s.id} onClick={() => put('show', s.id === 'draft' ? '' : s.id)} className={cn('rounded-md px-3 py-1.5 text-[14px] font-medium', status === s.id ? 'bg-white/10 text-white' : 'text-calm hover:text-white')}>{s.label} <span className="tnum text-calm-faint">{count(s.id)}</span></button>
              ))}
            </div>
            <Select aria-label="Topic" value={topic} onChange={(e) => put('topic', e.target.value)} className="lg:hidden">
              <option value="">Every topic</option>
              {(['technical', 'core', 'hr'] as const).map((r) => <optgroup key={r} label={ROUND[r]}>{topics.filter((t) => t.round === r).map((t) => <option key={t.id} value={t.id}>{sentence(t.name)} ({waiting.get(t.id) ?? 0})</option>)}</optgroup>)}
            </Select>
            <div className="min-w-[200px] flex-1"><Input aria-label="Search the wording" placeholder="Search the wording" leftIcon={<Search size={16} aria-hidden />} value={text} onChange={(e) => setText(e.target.value)} className="!py-2" /></div>
          </div>
          <Wrong className="mt-3">{go.problem}</Wrong>
          <div className="mt-6 lg:grid lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-10">
            <nav aria-label="Topics" className="hidden max-h-[calc(100dvh-7rem)] overflow-y-auto pr-2 lg:sticky lg:top-20 lg:block lg:self-start">
              <TopicButton on={!topic} label="Every topic" n={[...waiting.values()].reduce((a, b) => a + b, 0)} onClick={() => put('topic', '')} />
              {(['technical', 'core', 'hr'] as const).map((r) => (
                <div key={r} className="mt-4">
                  <h2 className="px-2 text-[12px] font-medium text-calm-faint">{ROUND[r]}</h2>
                  {topics.filter((t) => t.round === r).map((t) => <TopicButton key={t.id} on={topic === t.id} label={sentence(t.name)} n={waiting.get(t.id) ?? 0} onClick={() => put('topic', t.id)} />)}
                </div>
              ))}
            </nav>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[17px] font-semibold">{topic ? sentence(topicOf.get(topic)?.name ?? '') : 'Every topic'} <span className="tnum font-normal text-calm-faint">{shown.length}</span></h2>
                <div className="flex flex-wrap gap-2">
                  {topic && <Button size="sm" variant="ghost" loading={go.busy} onClick={() => void draft()}>Have the AI draft five</Button>}
                  {status !== 'approved' && shown.length > 1 && shown.length <= 60 && (
                    <Button size="sm" variant="secondary" disabled={go.busy} onClick={() => void ask({ title: `Approve all ${shown.length} shown?`, body: 'Do this only after reading them. Students are asked them from now on.', action: 'Approve them' }).then((yes) => yes && decide(shown, 'approved'))}>Approve all {shown.length}</Button>
                  )}
                </div>
              </div>
              {topic && topicOf.get(topic)?.safety && <p className="mt-1 text-[13px] text-warning">Safety topic. A wrong marking point here teaches something dangerous, so check these with someone who has been to sea.</p>}
              {shown.length === 0 ? (
                <Quiet className="mt-6">{status === 'draft' ? (text ? 'Nothing matches.' : 'All checked here.') : 'None.'}</Quiet>
              ) : (
                <Rows className="mt-4">
                  {shown.slice(0, 80).map((q) => (
                    <li key={q.id} className="py-5">
                      <p className="text-[13px] text-calm-faint">{sentence([!topic && topicOf.get(q.topicId)?.name, LEVEL[q.level]!.toLowerCase(), SOURCE[q.source] ?? q.source, q.companies.length > 0 && `for ${q.companies.map((c) => companyById(c)?.short ?? c).join(', ')}`, q.seenOn && `last heard ${day(q.seenOn, { year: true })}`, q.reviewer && `${q.status} by ${q.reviewer}`, q.asked > 0 && `asked ${plural(q.asked, 'time')}${q.percent !== null ? `, average ${q.percent}%` : ''}`].filter(Boolean).join(', '))}</p>
                      <p className="mt-1.5 max-w-[66ch] text-[16px] font-medium leading-[1.45]">{showBlanks(q.text)}</p>
                      <p className="mt-2 max-w-[70ch] whitespace-pre-line text-[14px] leading-[1.6] text-calm"><span className="text-white/90">Marked against: </span>{q.key || <span className="text-warning">nothing yet. Add marking points before approving.</span>}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {q.status !== 'approved' && <Button size="sm" leftIcon={<Check size={14} aria-hidden />} disabled={go.busy || !q.key.trim()} onClick={() => void decide([q], 'approved')}>Approve</Button>}
                        <Button size="sm" variant="secondary" leftIcon={<Pencil size={13} aria-hidden />} onClick={() => setOpen(q)}>Edit</Button>
                        {q.status === 'draft' && <Button size="sm" variant="ghost" leftIcon={<X size={14} aria-hidden />} disabled={go.busy} onClick={() => void decide([q], 'rejected')}>Reject</Button>}
                        {q.status !== 'draft' && <Button size="sm" variant="ghost" disabled={go.busy} onClick={() => void decide([q], 'draft')}>{q.status === 'approved' ? 'Stop using it' : 'Back to drafts'}</Button>}
                      </div>
                    </li>
                  ))}
                </Rows>
              )}
              {shown.length > 80 && <Quiet className="mt-4">Showing the first 80. Choose a topic to see the rest.</Quiet>}
            </div>
          </div>
        </>
      )}
      <Stale problem={bank.data ? bank.problem : null} />
      {open && <QuestionForm question={open === 'add' ? null : open} topics={topics} topic={topic} onClose={() => setOpen(null)} onSaved={async (said) => { await bank.reload(); setOpen(null); toast.success(said); }} />}
    </Shell>
  );
}

const TopicButton = ({ on, label, n, onClick }: { on: boolean; label: string; n: number; onClick: () => void }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className={cn('flex w-full items-baseline justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-[14px]', on ? 'bg-white/10 text-white' : n ? 'text-white/85 hover:bg-white/5' : 'text-calm-faint hover:bg-white/5')}>
    <span className="min-w-0">{label}</span><span className="tnum shrink-0 text-[13px] text-calm-faint">{n || ''}</span>
  </button>
);

/** How to write a question about the student. */
const BLANKS = `Words from the student’s form go in brackets: ${FORM_FIELDS.map((f) => `{${f.id}}`).join(' ')}. The company is {company}. Start with {?gap} for a question only for those who had a gap, or {!relative} for those without a relative at sea.`;

function QuestionForm({ question: q, topics, topic, onClose, onSaved }: { question: Question | null; topics: BankView['topics']; topic: string; onClose: () => void; onSaved: (said: string) => Promise<void> }) {
  const go = useAction();
  const [form, setForm] = useState({ topicId: q?.topicId ?? topic, level: String(q?.level ?? 2), text: q?.text ?? '', key: q?.key ?? '' });
  const [showOld, setShowOld] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const err = (field: string) => (go.field === field ? go.problem ?? undefined : undefined);
  const save = (approve: boolean) => void go.run(async () => {
    const level = Number(form.level);
    if (q) await api.patch(`/admin/questions/${encodeURIComponent(q.id)}`, { version: q.version, text: form.text, key: form.key, level, ...(approve ? { status: 'approved' } : {}) });
    else {
      const r = await api.post<{ id: string }>('/admin/questions', { topicId: form.topicId, level, text: form.text, key: form.key });
      if (approve) await api.post('/admin/questions/decide', { status: 'approved', items: [{ id: r.id, version: 1 }] });
    }
    await onSaved(approve ? 'Saved and approved.' : 'Saved as a draft.');
  });
  return (
    <Modal open onClose={onClose} size="lg" title={q ? 'Edit the question' : 'Write a question'} description={q?.status === 'approved' ? 'Students are not asked this version until it is approved again.' : undefined}>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); save(true); }} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {!q && (
            <Select label="Topic" value={form.topicId} onChange={set('topicId')} required error={err('topicId')}>
              <option value="">Choose a topic</option>
              {(['technical', 'core', 'hr'] as const).map((r) => <optgroup key={r} label={ROUND[r]}>{topics.filter((t) => t.round === r).map((t) => <option key={t.id} value={t.id}>{sentence(t.name)}</option>)}</optgroup>)}
            </Select>
          )}
          <Select label="Level" value={form.level} onChange={set('level')}><option value="1">1, recall a fact</option><option value="2">2, explain why</option><option value="3">3, use it in a situation</option></Select>
        </div>
        <Textarea label="Question, as it is spoken" hint={BLANKS} value={form.text} onChange={set('text')} rows={3} required minLength={8} maxLength={500} error={err('text')} />
        <Textarea label="Marking points" hint="What a good answer has to say. The mark is decided by these, so write them for someone who does not know the subject." value={form.key} onChange={set('key')} rows={5} maxLength={1200} error={err('key')} />
        {!['topicId', 'text', 'key'].includes(go.field ?? '') && <Wrong>{go.problem}</Wrong>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {q && q.version > 1 && <Button variant="ghost" className="mr-auto" onClick={() => setShowOld((v) => !v)}>{showOld ? 'Hide earlier versions' : 'Earlier versions'}</Button>}
          <Button variant="secondary" disabled={go.busy} onClick={() => save(false)}>Save as a draft</Button>
          <Button type="submit" loading={go.busy}>Save and approve</Button>
        </div>
        {q && showOld && <Versions id={q.id} />}
      </form>
    </Modal>
  );
}

function Versions({ id }: { id: string }) {
  const { data, problem, reload } = useApi<VersionsView<{ text: string; key: string; level: number; status: ReviewStatus }>>(`/admin/questions/${encodeURIComponent(id)}/history`);
  if (!data) return problem ? <Problem message={problem} onRetry={() => void reload()} /> : <Loading />;
  return (
    <ul className="divide-y divide-white/10 border-t border-white/10">
      {data.versions.map((v) => (
        <li key={v.version} className="py-3 text-[14px]">
          <p className="flex items-center gap-2 text-[13px] text-calm-faint">Version {v.version}, changed {moment(v.at)}{v.by && ` by ${v.by}`} <Badge variant="outline">{v.data.status}</Badge></p>
          <p className="mt-1">{showBlanks(v.data.text)}</p>
          <p className="mt-1 text-calm">{v.data.key}</p>
        </li>
      ))}
    </ul>
  );
}
