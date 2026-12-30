/** The student's form: what a real panel has in front of it. */
import { useState, type FormEvent } from 'react';
import { FORM_FIELDS, type Form as Filled } from '../../../shared/form';
import type { FormView } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { PageTitle, Wrong, ago, pending } from '../../components/parts';
import { Button, Input, Textarea, useToast } from '../../components/ui';

export default function Form() {
  const answer = useApi<FormView>('/form');
  const d = answer.data;
  return (
    <Shell width="narrow" title="Your form">
      <PageTitle back={{ to: '/interviews', label: 'Interviews' }} note={`The interviewers read this and ask about it, as a real panel does. It never changes a mark. Leave out anything you do not want to talk about.${d?.updatedAt ? ` Last changed: ${ago(d.updatedAt)}.` : ''}`}>Your form</PageTitle>
      {pending(answer) ?? <Fields key={d!.updatedAt} form={d!.form} onSaved={(f) => answer.set(() => f)} />}
    </Shell>
  );
}

function Fields({ form, onSaved }: { form: Filled; onSaved: (f: FormView) => void }) {
  const [now, setNow] = useState<Filled>(form);
  const go = useAction();
  const toast = useToast();
  const changed = FORM_FIELDS.some((f) => (now[f.id] ?? '').trim() !== (form[f.id] ?? ''));
  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      const saved = await api.put<FormView>('/form', now);
      onSaved(saved);
      toast.success('Saved. The next interview uses it.');
    });
  };
  return (
    <form onSubmit={save} className="settle settle-1 mt-7 space-y-5">
      {FORM_FIELDS.map((f) => {
        const props = { label: f.label, hint: f.hint || undefined, value: now[f.id] ?? '', maxLength: f.max, onChange: (e: { target: { value: string } }) => setNow({ ...now, [f.id]: e.target.value }) };
        return f.max > 160 ? <Textarea key={f.id} {...props} rows={2} className="!min-h-[64px]" /> : <Input key={f.id} {...props} />;
      })}
      <p className="max-w-[60ch] text-[14px] leading-[1.55] text-calm">We do not ask for your family’s income, your religion, your caste or your health, and the interviewers do not either. Your teacher does not see this form, but an answer about it is in your report like any other.</p>
      <Wrong>{go.problem}</Wrong>
      <Button type="submit" size="lg" loading={go.busy} disabled={!changed}>Save my form</Button>
    </form>
  );
}
