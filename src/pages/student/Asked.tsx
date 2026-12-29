/** What was asked in a real interview or test, written down while it is fresh. */
import { useState, type FormEvent } from 'react';
import { COMPANIES } from '../../../shared/companies';
import type { FieldOutcome, FieldReport, FieldStage } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { PageTitle, Quiet, Rows, Section, Wrong, day, pending, plural, today } from '../../components/parts';
import { OUTCOME, STAGE } from '../../components/field';
import { Button, Input, Modal, Select, Textarea, useConfirm, useToast } from '../../components/ui';

export default function Asked() {
  const list = useApi<{ reports: FieldReport[] }>('/field-reports');
  const [open, setOpen] = useState<'new' | FieldReport | null>(null);
  const go = useAction();
  const ask = useConfirm();
  const toast = useToast();
  const reports = list.data?.reports ?? [];
  const remove = async (r: FieldReport) => {
    if (!(await ask({ title: 'Remove this?', body: 'Questions that are already in the bank stay there, without your name.', action: 'Remove', danger: true }))) return;
    void go.run(async () => {
      await api.delete(`/field-reports/${r.id}`);
      await list.reload();
    });
  };
  return (
    <Shell width="read" title="Real interviews">
      <PageTitle
        back={{ to: '/reports', label: 'Reports' }}
        note="After a real test or interview, write down what they asked, the same day if you can. You read it before the next round, your teacher sees who needs what, and the questions make this practice closer to the real thing."
        actions={<Button onClick={() => setOpen('new')}>Write one down</Button>}
      >
        Real interviews
      </PageTitle>
      <Wrong className="mt-3">{go.problem}</Wrong>
      {pending(list) ?? (reports.length ? reports.map((r) => (
        <Section key={r.id} title={r.companyName} note={`${STAGE[r.stage]}, ${day(r.heldOn)}. ${OUTCOME[r.outcome]}.`} action={<span className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setOpen(r)}>Change</Button><Button size="sm" variant="ghost" onClick={() => void remove(r)}>Remove</Button></span>}>
          {r.questions.length > 0 && <Rows>{r.questions.map((q) => <li key={q} className="py-2.5 text-[15px] leading-[1.5]">{q}</li>)}</Rows>}
          {r.notes && <p className="mt-3 max-w-[64ch] whitespace-pre-line text-[14px] leading-[1.55] text-calm">{r.notes}</p>}
        </Section>
      )) : <Quiet className="mt-8">Nothing here yet. Come back after your first real test or interview.</Quiet>)}
      {open && <Write report={open === 'new' ? null : open} onClose={() => setOpen(null)} onSaved={async (n) => { await list.reload(); setOpen(null); toast.success(n ? `Thank you. ${plural(n, 'question')} saved.` : 'Saved.'); }} />}
    </Shell>
  );
}

function Write({ report: r, onClose, onSaved }: { report: FieldReport | null; onClose: () => void; onSaved: (n: number) => Promise<void> }) {
  const [form, setForm] = useState({
    company: r?.company ?? '', companyName: r?.company === 'other' ? r.companyName : '', heldOn: r?.heldOn ?? today(), stage: r?.stage ?? 'interview' as FieldStage, outcome: r?.outcome ?? 'waiting' as FieldOutcome,
    questions: r?.questions.join('\n') ?? '', notes: r?.notes ?? '',
  });
  const go = useAction();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const err = (field: string) => (go.field === field ? go.problem ?? undefined : undefined);
  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      const questions = form.questions.split('\n').map((q) => q.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').trim()).filter(Boolean);
      const body = { ...form, questions };
      await (r ? api.patch(`/field-reports/${r.id}`, body) : api.post('/field-reports', body));
      await onSaved(questions.length);
    });
  };
  return (
    <Modal open onClose={onClose} size="lg" title={r ? 'Change what you wrote' : 'What were you asked?'}>
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Company" value={form.company} onChange={set('company')} required error={err('company')}>
            <option value="">Choose a company</option>
            {COMPANIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="other">Another company</option>
          </Select>
          {form.company === 'other' && <Input label="Its name" value={form.companyName} onChange={set('companyName')} required maxLength={120} error={err('companyName')} />}
          <Select label="What was it?" value={form.stage} onChange={set('stage')}>{Object.entries(STAGE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          <Input label="On which day?" type="date" max={today()} value={form.heldOn} onChange={set('heldOn')} required error={err('heldOn')} />
          <Select label="How did it go?" value={form.outcome} onChange={set('outcome')}>{Object.entries(OUTCOME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        </div>
        <Textarea label="The questions, one on each line" hint="As well as you remember. Do not write anybody’s name." value={form.questions} onChange={set('questions')} rows={6} error={err('questions')} />
        <Textarea label="What was it like? (optional)" hint="How many people, how long, what surprised you. Only you and your teacher read this." value={form.notes} onChange={set('notes')} rows={3} maxLength={2000} />
        {!['company', 'companyName', 'heldOn', 'questions'].includes(go.field ?? '') && <Wrong>{go.problem}</Wrong>}
        <p className="text-[13px] leading-[1.5] text-calm">If the company asked you to keep its test secret, respect that and leave the questions out.</p>
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={go.busy}>Save</Button></div>
      </form>
    </Modal>
  );
}
