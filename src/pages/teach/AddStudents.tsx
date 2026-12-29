/** Adding one student by hand, or a whole list pasted from a spreadsheet. */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { readStudents, type StudentField } from '../../../shared/csv';
import type { AddResult, BatchView } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction } from '../../api/useApi';
import type { MadeLink } from '../../components/LinksOnce';
import { Wrong, mobile, plural, tableHead } from '../../components/parts';
import { Button, Input, Modal, Textarea } from '../../components/ui';
import { useInstitute } from '../../lib/institute';
import { BatchSelect } from './shared';

interface Props {
  batches: BatchView[];
  batch: string;
  onClose: () => void;
  onAdded: (people: MadeLink[]) => void;
}
const linksOf = (r: AddResult): MadeLink[] => r.added.map((a) => ({ id: a.id, name: a.name, phone: a.phone, email: a.email, joinCode: a.code ?? undefined }));
const current = (batches: BatchView[], batch: string) => (batches.some((b) => b.id === batch) ? batch : batches.filter((b) => !b.ended && !b.archived).length === 1 ? batches.find((b) => !b.ended && !b.archived)!.id : '');

export function AddStudent({ batches, batch, onClose, onAdded }: Props) {
  const { on } = useInstitute();
  const [form, setForm] = useState({ name: '', phone: '', email: '', rollNo: '' });
  const [batchId, setBatchId] = useState(() => current(batches, batch));
  const [refused, setRefused] = useState<string | null>(null);
  const go = useAction();
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const save = (e: FormEvent) => {
    e.preventDefault();
    setRefused(null);
    void go.run(async () => {
      const r = await api.post<AddResult>(on('/teach/students'), { people: [form], batchId: batchId || null });
      if (r.added.length) onAdded(linksOf(r));
      else setRefused(`${r.skipped[0]?.reason ?? 'That student could not be added'}.`);
    });
  };
  return (
    <Modal open onClose={onClose} title="Add a student">
      <form onSubmit={save} className="space-y-4">
        <Input label="Full name" value={form.name} onChange={set('name')} required minLength={2} maxLength={120} autoComplete="off" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Mobile number" type="tel" value={form.phone} onChange={set('phone')} maxLength={30} autoComplete="off" />
          <Input label="Email" type="email" value={form.email} onChange={set('email')} maxLength={254} autoComplete="off" />
          <Input label="Roll number" value={form.rollNo} onChange={set('rollNo')} maxLength={40} autoComplete="off" />
          <BatchSelect label="Batch" none="No batch yet" batches={batches} value={batchId} onChange={(e) => setBatchId(e.target.value)} />
        </div>
        <p className="text-[13px] text-calm">With a number or an email here, only that person can use the link. Without either, whoever opens it first can.</p>
        <Wrong>{refused ?? go.problem}</Wrong>
        <div className="flex justify-end gap-2 pt-1"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={go.busy}>Add and make a link</Button></div>
      </form>
    </Modal>
  );
}

const COLUMN: Record<StudentField, string> = { name: 'Name', phone: 'Mobile', email: 'Email', rollNo: 'Roll number', guardianName: 'Guardian', guardianContact: 'Guardian’s contact' };
const SAMPLE = 'Name, Mobile, Roll number\nAsha Nair, 98450 12345, 21\nRohit Kulkarni, 98450 12346, 22';

export function ImportStudents({ batches, batch, onClose, onAdded }: Props) {
  const { on } = useInstitute();
  const [text, setText] = useState('');
  const [batchId, setBatchId] = useState(() => current(batches, batch));
  const [preview, setPreview] = useState<AddResult | null>(null);
  const go = useAction();
  const found = useMemo(() => readStudents(text), [text]);
  const fields = found.columns.filter((c): c is StudentField => c !== null);
  useEffect(() => setPreview(null), [text, batchId]);
  const file = async (f: File | undefined) => {
    if (!f) return;
    if (/\.xlsx?$/i.test(f.name)) return void go.run(() => Promise.reject(new Error('This is an Excel file. In Excel, select the cells and copy them, then paste here. Or save the sheet as CSV first.')));
    if (f.size > 1_000_000) return void go.run(() => Promise.reject(new Error('That file is too large for a class list.')));
    go.clear();
    setText(await f.text());
  };
  const send = (dryRun: boolean) =>
    void go.run(async () => {
      const r = await api.post<AddResult>(on('/teach/students'), { people: found.rows, batchId: batchId || null, dryRun });
      if (dryRun) setPreview(r);
      else onAdded(linksOf(r));
    });
  return (
    <Modal
      open
      onClose={onClose}
      closeOnBackdrop={false}
      size="lg"
      title={preview ? 'Check the list' : 'Bring in a list'}
      description={preview ? undefined : 'Copy the cells in Excel or Google Sheets and paste them here. Headings help, but are not needed.'}
      footer={preview ? (
        <><Button variant="ghost" onClick={() => setPreview(null)}>Back</Button><Button loading={go.busy} disabled={!preview.added.length} onClick={() => send(false)}>Add {plural(preview.added.length, 'student')}</Button></>
      ) : (
        <><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={go.busy} disabled={!found.rows.length || !fields.includes('name')} onClick={() => send(true)}>Check {found.rows.length ? plural(found.rows.length, 'row') : 'the list'}</Button></>
      )}
    >
      {preview ? (
        <div className="space-y-5 text-[14px]">
          <p>{plural(preview.added.length, 'student is', 'students are')} ready to add{batchId && ` to ${batches.find((b) => b.id === batchId)?.name}`}.</p>
          {preview.skipped.length > 0 && (
            <div>
              <h3 className="font-semibold text-warning">{plural(preview.skipped.length, 'row')} will be left out</h3>
              <ul className="mt-2 divide-y divide-white/10 border-y border-white/10">{preview.skipped.map((s) => <li key={s.row} className="flex justify-between gap-4 py-2"><span>{s.name || 'No name'} <span className="text-calm-faint">(row {s.row})</span></span><span className="text-right text-calm">{s.reason}</span></li>)}</ul>
            </div>
          )}
          {preview.added.length > 0 && (
            <div className="relative overflow-x-auto">
              <table className="w-full"><thead><tr className={tableHead}><th className="py-2 pr-4 font-normal">Name</th><th className="py-2 pr-4 font-normal">Mobile</th><th className="py-2 font-normal">Email</th></tr></thead>
                <tbody>{preview.added.map((a) => <tr key={a.row} className="border-b border-white/5"><td className="py-1.5 pr-4">{a.name}</td><td className="tnum py-1.5 pr-4 text-calm">{mobile(a.phone)}</td><td className="py-1.5 text-calm">{a.email}</td></tr>)}</tbody></table>
            </div>
          )}
          <Wrong>{go.problem}</Wrong>
        </div>
      ) : (
        <div className="space-y-4">
          <Textarea aria-label="The list" value={text} onChange={(e) => setText(e.target.value)} rows={9} placeholder={SAMPLE} className="font-mono !text-[14px]" spellCheck={false} />
          <div className="flex flex-wrap items-center gap-3 text-[14px] text-calm">
            <label className="cursor-pointer rounded text-white underline underline-offset-4 focus-within:outline focus-within:outline-2">Or choose a CSV file<input type="file" accept=".csv,.txt,.tsv,text/csv,.xlsx,.xls" className="sr-only" onChange={(e) => { void file(e.target.files?.[0]); e.target.value = ''; }} /></label>
            {found.rows.length > 0 && <span>Found: {fields.length ? fields.map((f) => COLUMN[f].toLowerCase()).join(', ') : 'nothing I recognise'}</span>}
          </div>
          {found.rows.length > 0 && !fields.includes('name') && <Wrong>There is no column of names. Add a heading row with the word Name.</Wrong>}
          <BatchSelect label="Put them in" none="No batch yet" batches={batches} value={batchId} onChange={(e) => setBatchId(e.target.value)} />
          <Wrong>{go.problem}</Wrong>
        </div>
      )}
    </Modal>
  );
}
