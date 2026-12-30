/** The questions of the written test. As with the interview bank, a live site asks only what a person approved. */
import { useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Check, Pencil, Search, X } from 'lucide-react';
import { SUBJECT_NAME, SUBJECTS } from '../../../shared/cet/papers';
import { readQuestions } from '../../../shared/cet/sheet';
import type { CetBankView, CetImport, ReviewStatus } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { LETTER } from '../../components/TestResult';
import { PageTitle, Quiet, Rows, Stale, Wrong, pending, plural, sentence } from '../../components/parts';
import { Button, Input, Modal, Select, Textarea, useConfirm, useToast } from '../../components/ui';
import { cn } from '../../lib/cn';

type Question = CetBankView['questions'][number];
const STATUSES: Array<{ id: ReviewStatus; label: string }> = [{ id: 'draft', label: 'To check' }, { id: 'approved', label: 'Approved' }, { id: 'rejected', label: 'Rejected' }];
const LEVEL = ['', 'easy', 'medium', 'hard'];
const SOURCE = { written: 'from the starting set', made: 'worked out by a formula', person: 'added here' };
const PAGE = 40;

export default function TestQuestions() {
  const bank = useApi<CetBankView>('/admin/cet');
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState('');
  const [many, setMany] = useState(PAGE);
  const [open, setOpen] = useState<'add' | 'import' | Question | null>(null);
  const go = useAction();
  const ask = useConfirm();
  const toast = useToast();
  const status = (params.get('show') ?? 'draft') as ReviewStatus;
  const where = params.get('in') ?? '';
  const source = params.get('from') ?? '';
  const put = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setMany(PAGE);
    setParams(next, { replace: true });
  };
  const all = bank.data?.questions;
  const topics = bank.data?.topics ?? [];
  const inPlace = useMemo(() => (all ?? []).filter((q) => (!where || q.subject === where || q.topicId === where) && (!source || q.source === source)), [all, where, source]);
  const shown = useMemo(() => {
    const t = text.trim().toLowerCase();
    return inPlace.filter((q) => q.status === status && (!t || `${q.text} ${q.options.join(' ')} ${q.solution}`.toLowerCase().includes(t)));
  }, [inPlace, status, text]);
  const name = new Map(topics.map((t) => [t.id, t.name]));
  const count = (s: ReviewStatus) => inPlace.filter((q) => q.status === s).length;
  const left = (f: (q: Question) => boolean) => (all ?? []).filter((q) => q.status === status && (!source || q.source === source) && f(q)).length;

  const decide = (items: Question[], to: ReviewStatus) => go.run(async () => {
    const r = await api.post<{ saved: number; skipped: number }>('/admin/cet/decide', { status: to, items: items.map((q) => ({ id: q.id, version: q.version })) });
    if (items.length === 1 && r.saved === 1) bank.set((b) => ({ ...b, questions: b.questions.map((q) => (q.id === items[0]!.id ? { ...q, status: to } : q)) }));
    else await bank.reload();
    if (r.skipped) toast.warning(`${plural(r.skipped, 'question was', 'questions were')} left as they are: changed since you loaded this page.`);
    else if (items.length > 1) toast.success(`${plural(r.saved, 'question')} ${to === 'draft' ? 'sent back' : to}.`);
  });
  const place = where ? (where in SUBJECT_NAME ? SUBJECT_NAME[where as keyof typeof SUBJECT_NAME] : name.get(where) ?? 'Topic') : 'Every subject';

  return (
    <Shell width="wide" title="Test questions">
      <PageTitle note="For IMU-CET and the company tests. The right answer is marked. Students get only approved questions." actions={<><Button variant="ghost" onClick={() => setOpen('import')}>Bring in a list</Button><Button variant="secondary" onClick={() => setOpen('add')}>Write a question</Button></>}>Test questions</PageTitle>
      {pending(bank) ?? (
        <>
          {bank.data!.missing.length > 0 && <p className="mt-4 max-w-[76ch] border-l-2 border-warning pl-3 text-[14px] leading-[1.55]">Not enough approved questions yet for: {bank.data!.missing.join('; ')}. Students cannot start these on a live site.</p>}
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-border p-0.5" role="group" aria-label="Show">
              {STATUSES.map((s) => (
                <button key={s.id} type="button" aria-pressed={status === s.id} onClick={() => put('show', s.id === 'draft' ? '' : s.id)} className={cn('rounded-md px-3 py-1.5 text-[14px] font-medium', status === s.id ? 'bg-white/10 text-white' : 'text-calm hover:text-white')}>{s.label} <span className="tnum text-calm-faint">{count(s.id)}</span></button>
              ))}
            </div>
            <Select aria-label="Subject or topic" value={where} onChange={(e) => put('in', e.target.value)}>
              <option value="">Every subject ({left(() => true)})</option>
              {SUBJECTS.map((s) => (
                <optgroup key={s} label={SUBJECT_NAME[s]}>
                  <option value={s}>All of {SUBJECT_NAME[s].toLowerCase().replace('english', 'English')} ({left((q) => q.subject === s)})</option>
                  {topics.filter((t) => t.subject === s).map((t) => <option key={t.id} value={t.id}>{t.name} ({left((q) => q.topicId === t.id)})</option>)}
                </optgroup>
              ))}
            </Select>
            <Select aria-label="Where from" value={source} onChange={(e) => put('from', e.target.value)}><option value="">From anywhere</option>{Object.entries(SOURCE).map(([k, v]) => <option key={k} value={k}>{sentence(v)}</option>)}</Select>
            <div className="min-w-[200px] flex-1"><Input aria-label="Search the wording" placeholder="Search the wording" leftIcon={<Search size={16} aria-hidden />} value={text} onChange={(e) => { setText(e.target.value); setMany(PAGE); }} className="!py-2" /></div>
          </div>
          <Wrong className="mt-3">{go.problem}</Wrong>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[17px] font-semibold">{place} <span className="tnum font-normal text-calm-faint">{shown.length}</span></h2>
            {status !== 'approved' && shown.length > 1 && (
              <Button size="sm" variant="secondary" loading={go.busy} onClick={() => void ask({
                title: `Approve all ${shown.length} shown?`,
                body: 'Students are asked them from now on, and are marked by the answer you see here. Have someone who teaches the subject read the list first: one wrong answer teaches a mistake.',
                action: 'Approve them',
              }).then((yes) => yes && decide(shown, 'approved'))}>Approve all {shown.length}</Button>
            )}
          </div>
          {shown.length ? (
            <Rows className="mt-4">
              {shown.slice(0, many).map((q) => (
                <li key={q.id} className="py-5">
                  <p className="text-[13px] text-calm-faint">{sentence([name.get(q.topicId) !== place && name.get(q.topicId), LEVEL[q.level], SOURCE[q.source], q.reviewer && `${q.status} by ${q.reviewer}`, q.tried > 0 && `${q.percent}% right of ${q.tried}`].filter(Boolean).join(', '))}</p>
                  {q.tried >= 5 && q.percent !== null && q.percent < 20 && <p className="mt-1 text-[13px] text-warning">Nearly everyone gets this wrong. Check that the marked answer is the right one.</p>}
                  <p className="mt-1.5 max-w-[68ch] whitespace-pre-line text-[16px] font-medium leading-[1.45]">{q.text}</p>
                  <ol className="mt-2 grid max-w-[68ch] gap-x-6 gap-y-1 text-[14px] sm:grid-cols-2">
                    {q.options.map((o, i) => <li key={i} className={cn('flex gap-2.5', i === q.answer ? 'font-semibold text-white' : 'text-calm')}><span className="w-3 shrink-0">{LETTER[i]}</span><span className="min-w-0 break-words">{o}{i === q.answer && <Check size={14} className="ml-1.5 inline text-success" aria-label="Right answer" />}</span></li>)}
                  </ol>
                  <p className="mt-2 max-w-[70ch] whitespace-pre-line text-[14px] leading-[1.55] text-calm">{q.solution || <span className="text-warning">No solution yet.</span>}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {q.status !== 'approved' && <Button size="sm" leftIcon={<Check size={14} aria-hidden />} disabled={go.busy} onClick={() => void decide([q], 'approved')}>Approve</Button>}
                    <Button size="sm" variant="secondary" leftIcon={<Pencil size={13} aria-hidden />} onClick={() => setOpen(q)}>Edit</Button>
                    {q.status === 'draft' && <Button size="sm" variant="ghost" leftIcon={<X size={14} aria-hidden />} disabled={go.busy} onClick={() => void decide([q], 'rejected')}>Reject</Button>}
                    {q.status !== 'draft' && <Button size="sm" variant="ghost" disabled={go.busy} onClick={() => void decide([q], 'draft')}>{q.status === 'approved' ? 'Stop using it' : 'Back to drafts'}</Button>}
                  </div>
                </li>
              ))}
            </Rows>
          ) : <Quiet className="mt-6">{status === 'draft' ? (text ? 'Nothing matches.' : 'All checked here.') : 'None.'}</Quiet>}
          {shown.length > many && <Button className="mt-4" variant="ghost" onClick={() => setMany((n) => n + PAGE)}>Show {Math.min(PAGE, shown.length - many)} more of {shown.length - many}</Button>}
        </>
      )}
      <Stale problem={bank.data ? bank.problem : null} />
      {open === 'import' && <Import topics={topics} onClose={() => setOpen(null)} onAdded={async (n) => { await bank.reload(); setOpen(null); put('from', 'person'); toast.success(`${plural(n, 'question')} added as drafts.`); }} />}
      {open && open !== 'import' && <QuestionForm question={open === 'add' ? null : open} topics={topics} topic={name.has(where) ? where : ''} onClose={() => setOpen(null)} onSaved={async (said) => { await bank.reload(); setOpen(null); toast.success(said); }} />}
    </Shell>
  );
}

const Topics = ({ topics }: { topics: CetBankView['topics'] }) => (
  <>{SUBJECTS.map((s) => <optgroup key={s} label={SUBJECT_NAME[s]}>{topics.filter((t) => t.subject === s).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>)}</>
);

function QuestionForm({ question: q, topics, topic, onClose, onSaved }: { question: Question | null; topics: CetBankView['topics']; topic: string; onClose: () => void; onSaved: (said: string) => Promise<void> }) {
  const go = useAction();
  const [form, setForm] = useState({ topicId: q?.topicId ?? topic, level: String(q?.level ?? 2), text: q?.text ?? '', solution: q?.solution ?? '' });
  const [options, setOptions] = useState(q?.options ?? ['', '', '', '']);
  const [answer, setAnswer] = useState(q?.answer ?? 0);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const err = (field: string) => (go.field === field ? go.problem ?? undefined : undefined);
  const save = (approve: boolean) => void go.run(async () => {
    const body = { level: Number(form.level), text: form.text, options, answer, solution: form.solution };
    if (q) await api.patch(`/admin/cet/${encodeURIComponent(q.id)}`, { version: q.version, ...body, ...(approve ? { status: 'approved' } : {}) });
    else {
      const r = await api.post<{ id: string }>('/admin/cet', { topicId: form.topicId, ...body });
      if (approve) await api.post('/admin/cet/decide', { status: 'approved', items: [{ id: r.id, version: 1 }] });
    }
    await onSaved(approve ? 'Saved and approved.' : 'Saved as a draft.');
  });
  return (
    <Modal open onClose={onClose} size="lg" title={q ? 'Edit the question' : 'Write a question'} description={q?.status === 'approved' ? 'Students are not asked this version until it is approved again. Tests already marked keep their marks.' : undefined}>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); save(true); }} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {!q && <Select label="Topic" value={form.topicId} onChange={set('topicId')} required error={err('topicId')}><option value="">Choose a topic</option><Topics topics={topics} /></Select>}
          <Select label="Level" value={form.level} onChange={set('level')}><option value="1">Easy</option><option value="2">Medium</option><option value="3">Hard</option></Select>
        </div>
        <Textarea label="Question" value={form.text} onChange={set('text')} rows={3} required maxLength={1000} error={err('text')} />
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-white/90">Four answers. Choose the right one.</legend>
          <div className="space-y-2">
            {options.map((o, i) => (
              <div key={i} className="flex items-center gap-3">
                <input type="radio" name="right" className="h-4 w-4 shrink-0 accent-accent" aria-label={`${LETTER[i]} is the right answer`} checked={answer === i} onChange={() => setAnswer(i)} />
                <div className="flex-1"><Input aria-label={`Answer ${LETTER[i]}`} value={o} onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} required maxLength={300} /></div>
              </div>
            ))}
          </div>
          <Wrong className="mt-1.5">{err('options')}</Wrong>
        </fieldset>
        <Textarea label="Solution" hint="Shown after the answer. Say why, in a line or two." value={form.solution} onChange={set('solution')} rows={3} maxLength={1500} />
        {!['topicId', 'text', 'options'].includes(go.field ?? '') && <Wrong>{go.problem}</Wrong>}
        <div className="flex flex-wrap justify-end gap-2"><Button variant="secondary" disabled={go.busy} onClick={() => save(false)}>Save as a draft</Button><Button type="submit" loading={go.busy}>Save and approve</Button></div>
      </form>
    </Modal>
  );
}

const SAMPLE = 'Topic\tQuestion\tA\tB\tC\tD\tAnswer\tSolution\nMotion in a straight line\tA ship covers 24 nautical miles in 2 hours. Its speed is\t12 knots\t24 knots\t48 knots\t6 knots\tA\t24 divided by 2 is 12.';

function Import({ topics, onClose, onAdded }: { topics: CetBankView['topics']; onClose: () => void; onAdded: (n: number) => Promise<void> }) {
  const [text, setText] = useState('');
  const [topicId, setTopicId] = useState('');
  const [checked, setChecked] = useState<CetImport | null>(null);
  const go = useAction();
  const sheet = useMemo(() => readQuestions(text, topicId), [text, topicId]);
  const change = (f: () => void) => { setChecked(null); go.clear(); f(); };
  const file = async (f: File | undefined) => {
    if (!f) return;
    if (/\.xlsx?$/i.test(f.name)) return void go.run(() => Promise.reject(new Error('This is an Excel file. In Excel, select the cells and copy them, then paste here. Or save the sheet as CSV first.')));
    if (f.size > 1_500_000) return void go.run(() => Promise.reject(new Error('That file is too large. Bring in up to 1,000 questions at a time.')));
    const t = await f.text();
    change(() => setText(t));
  };
  const send = (dryRun: boolean) => void go.run(async () => {
    const r = await api.post<CetImport>('/admin/cet/import', { rows: sheet.rows, dryRun });
    if (dryRun) setChecked(r);
    else await onAdded(r.added);
  });
  const left = [...sheet.bad, ...(checked?.skipped ?? []).map((s) => ({ row: sheet.at[s.row - 1] ?? s.row, reason: s.reason }))].sort((a, b) => a.row - b.row);
  return (
    <Modal
      open onClose={onClose} closeOnBackdrop={false} size="lg" title="Bring in a list of questions"
      description="Copy the cells in Excel or Google Sheets and paste them here. The first row names the columns: Topic, Question, A, B, C, D, Answer, Solution, Level. Bring in only questions you wrote or may use."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button>{checked ? <Button loading={go.busy} disabled={!checked.added} onClick={() => send(false)}>Add {plural(checked.added, 'draft')}</Button> : <Button loading={go.busy} disabled={!sheet.rows.length || sheet.rows.length > 1000} onClick={() => send(true)}>Check {sheet.rows.length ? plural(sheet.rows.length, 'question') : 'the list'}</Button>}</>}
    >
      <div className="space-y-4 text-[14px]">
        <Textarea aria-label="The list" value={text} onChange={(e) => change(() => setText(e.target.value))} rows={9} placeholder={SAMPLE} className="font-mono !text-[14px]" spellCheck={false} />
        <label className="inline-block cursor-pointer rounded text-white underline underline-offset-4 focus-within:outline focus-within:outline-2">Or choose a CSV file<input type="file" accept=".csv,.txt,.tsv,text/csv,.xlsx,.xls" className="sr-only" onChange={(e) => { void file(e.target.files?.[0]); e.target.value = ''; }} /></label>
        <Select label="Topic for rows that name none" value={topicId} onChange={(e) => change(() => setTopicId(e.target.value))}><option value="">None</option><Topics topics={topics} /></Select>
        {sheet.problem && <Wrong>{sheet.problem}</Wrong>}
        {sheet.rows.length > 1000 && <Wrong>Bring in up to 1,000 at a time.</Wrong>}
        {checked && <p>{plural(checked.added, 'question is', 'questions are')} ready to add. They come in as drafts.</p>}
        {left.length > 0 && (
          <div>
            <h3 className="font-semibold text-warning">{plural(left.length, 'row')} will be left out</h3>
            <ul className="mt-2 max-h-48 divide-y divide-white/10 overflow-y-auto border-y border-white/10">{left.map((s) => <li key={`${s.row}${s.reason}`} className="flex justify-between gap-4 py-2"><span>Row {s.row}</span><span className="text-right text-calm">{s.reason}</span></li>)}</ul>
          </div>
        )}
        <Wrong>{go.problem}</Wrong>
      </div>
    </Modal>
  );
}
