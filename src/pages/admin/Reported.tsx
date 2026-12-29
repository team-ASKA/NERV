/** Questions that students heard in real interviews, on their way into the bank. Whose they were is not shown. */
import { useState, type FormEvent } from 'react';
import type { BankView, ReviewFieldReport } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { PageTitle, Quiet, ROUND, Rows, Section, Wrong, day, pending, sentence } from '../../components/parts';
import { STAGE } from '../../components/field';
import { Button, Modal, Select, Textarea, useToast } from '../../components/ui';

type Asked = ReviewFieldReport['questions'][number];
interface Open { report: ReviewFieldReport; q: Asked }

export default function Reported() {
  const list = useApi<{ reports: ReviewFieldReport[] }>('/admin/field-reports');
  const [open, setOpen] = useState<Open | null>(null);
  const go = useAction();
  const toast = useToast();
  const act = (r: ReviewFieldReport, q: Asked, body: object, said: string) => void go.run(async () => {
    await api.post(`/admin/field-reports/${r.id}/questions/${q.n}`, body);
    await list.reload();
    toast.success(said);
  });
  const reports = list.data?.reports ?? [];
  return (
    <Shell width="wide" title="Reported questions">
      <PageTitle back={{ to: '/admin/questions', label: 'Questions' }} note="What students were asked in real tests and interviews. Put each in the bank, join it to one that is there, or set it aside. A question that names a person, or that a company asked to keep secret, is set aside.">Reported questions</PageTitle>
      <Wrong className="mt-3">{go.problem}</Wrong>
      {pending(list) ?? (reports.length ? reports.map((r) => (
        <Section key={r.id} title={`${r.companyName}, ${STAGE[r.stage].toLowerCase()}`} note={`Held on ${day(r.heldOn, { year: true })}${r.institute ? `, ${r.institute}` : ''}`}>
          <Rows>
            {r.questions.map((q) => (
              <li key={q.n} className="py-4">
                <p className="max-w-[70ch] text-[16px] font-medium leading-[1.45]">{q.text}</p>
                {q.state !== 'new' ? <p className="mt-1 text-[13px] text-calm">{q.state === 'used' ? 'In the bank' : 'Set aside'}</p> : (
                  <>
                    {q.like.length > 0 && (
                      <div className="mt-3 border-l-2 border-white/20 pl-4">
                        <p className="text-[13px] text-calm">Already in the bank?</p>
                        <ul className="mt-1 space-y-2">
                          {q.like.map((l) => (
                            <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[14px]">
                              <span className="min-w-0 max-w-[60ch] text-white/85">{l.text}</span>
                              <Button size="sm" variant="ghost" disabled={go.busy} onClick={() => act(r, q, { action: 'same', questionId: l.id }, 'Joined. The question now has this company and date.')}>It is this one</Button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" onClick={() => setOpen({ report: r, q })}>Add to the bank</Button>
                      <Button size="sm" variant="ghost" disabled={go.busy} onClick={() => act(r, q, { action: 'set_aside' }, 'Set aside.')}>Set aside</Button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </Rows>
        </Section>
      )) : <Quiet className="mt-8">Nothing waiting. Students write these down after a real test or interview.</Quiet>)}
      {open && <Add open={open} onClose={() => setOpen(null)} onSaved={async () => { await list.reload(); setOpen(null); toast.success('Added as a draft. Approve it under Questions.'); }} />}
    </Shell>
  );
}

function Add({ open: { report: r, q }, onClose, onSaved }: { open: Open; onClose: () => void; onSaved: () => Promise<void> }) {
  const bank = useApi<BankView>('/admin/questions');
  const [form, setForm] = useState({ topicId: '', level: '2', text: q.text, key: '' });
  const go = useAction();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      await api.post(`/admin/field-reports/${r.id}/questions/${q.n}`, { action: 'add', topicId: form.topicId, level: Number(form.level), text: form.text, key: form.key });
      await onSaved();
    });
  };
  return (
    <Modal open onClose={onClose} size="lg" title="Add to the bank" description="It is saved as a draft. Nobody is asked it before it is approved.">
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Topic" value={form.topicId} onChange={set('topicId')} required>
            <option value="">Choose a topic</option>
            {(['technical', 'core', 'hr'] as const).map((x) => <optgroup key={x} label={ROUND[x]}>{bank.data?.topics.filter((t) => t.round === x).map((t) => <option key={t.id} value={t.id}>{sentence(t.name)}</option>)}</optgroup>)}
          </Select>
          <Select label="Level" value={form.level} onChange={set('level')}><option value="1">1, recall a fact</option><option value="2">2, explain why</option><option value="3">3, use it in a situation</option></Select>
        </div>
        <Textarea label="Question, as it is spoken" value={form.text} onChange={set('text')} rows={3} required minLength={8} maxLength={500} />
        <Textarea label="Marking points" hint="What a good answer has to say. It cannot be approved without them." value={form.key} onChange={set('key')} rows={5} maxLength={1200} />
        <Wrong>{go.problem}</Wrong>
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={go.busy}>Add as a draft</Button></div>
      </form>
    </Modal>
  );
}
