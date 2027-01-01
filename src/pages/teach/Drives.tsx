/** Teacher view of Sponsorship Drives: post exact institute drive deadlines and track the batch application funnel. */
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Calendar, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { COMPANIES, companyById } from '../../../shared/companies';
import { TRACK_LABELS, type DriveStatus, type DriveTrackStatus } from '../../../shared/drives';
import type { TeachDrivesView } from '../../../shared/views';
import { api, words } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { PageTitle, Quiet, Section, Stale, Wrong, day, pending } from '../../components/parts';
import { Shell } from '../../components/Shell';
import { Button, Input, Modal, Select, Textarea, useConfirm, useToast } from '../../components/ui';
import { ArtIcon, CompanyLogo, IconTile, Pill, TONE, type Tone } from '../../components/visual';
import { cn } from '../../lib/cn';
import { useInstitute } from '../../lib/institute';

const STATUS_TONE: Record<DriveStatus, Tone> = {
  open: 'emerald',
  closing_soon: 'rose',
  upcoming: 'blue',
  check_notice: 'amber',
  closed: 'slate',
};

const TRACK_TONE: Record<DriveTrackStatus, Tone> = {
  interested: 'blue',
  applied: 'violet',
  test_done: 'cyan',
  interview_scheduled: 'amber',
  selected: 'emerald',
  not_selected: 'rose',
};

export default function TeachDrives() {
  const { on } = useInstitute();
  const view = useApi<TeachDrivesView>(on('/teach/drives'));
  const ask = useConfirm();
  const toast = useToast();
  const [adding, setAdding] = useState(false);

  const d = view.data;

  const remove = async (id: string, title: string) => {
    const ok = await ask({
      title: `Remove "${title}"?`,
      body: 'Students will no longer see this custom institute drive notice.',
      action: 'Remove',
      cancel: 'Keep',
    });
    if (!ok) return;
    try {
      await api.delete(on(`/teach/drives/${id}`));
      toast.success('Drive notice removed.');
      void view.reload();
    } catch (err) {
      toast.error(words(err));
    }
  };

  return (
    <Shell width="wide" title="Sponsorship Drives">
      <PageTitle
        note="Post exact sponsorship form dates & links for your batches, and track which companies your students are applying to."
        actions={
          <Button leftIcon={<Plus size={15} />} onClick={() => setAdding(true)}>
            Post drive notice
          </Button>
        }
      >
        Sponsorship Drives & Funnel
      </PageTitle>

      {pending(view) ?? (
        <>
          <Section title="Student application funnel" note="Live breakdown from student drive trackers">
            {d!.funnel.length ? (
              <div className="space-y-3">
                {d!.funnel.map((f) => (
                  <div key={f.driveKey} className="rounded-[15px] border border-border bg-surface p-4 shadow-[var(--lift)]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-[15px] font-semibold text-white">{f.title}</h3>
                        <p className="text-[12px] text-calm">{f.companyName} · {f.students.length} student{f.students.length === 1 ? '' : 's'} tracking</p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {f.interested > 0 && <Pill tone="blue" className="tnum">Interested {f.interested}</Pill>}
                        {f.applied > 0 && <Pill tone="violet" className="tnum">Applied {f.applied}</Pill>}
                        {f.testDone > 0 && <Pill tone="cyan" className="tnum">Test done {f.testDone}</Pill>}
                        {f.interviewScheduled > 0 && <Pill tone="amber" className="tnum">Interview {f.interviewScheduled}</Pill>}
                        {f.selected > 0 && <Pill tone="emerald" className="tnum">Selected {f.selected}</Pill>}
                        {f.notSelected > 0 && <Pill tone="rose" className="tnum">Not selected {f.notSelected}</Pill>}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
                      {f.students.map((st, idx) => (
                        <span key={`${st.memberId ?? st.name}-${idx}`} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-primary/50 px-2.5 py-1 text-[12px]">
                          {st.memberId ? (
                            <Link to={on(`/teach/students/${st.memberId}`)} className="font-medium text-white hover:underline">{st.name}</Link>
                          ) : (
                            <span className="font-medium text-white">{st.name}</span>
                          )}
                          <span className={cn('rounded px-1.5 py-0.5 text-[10.5px] font-semibold', TONE[TRACK_TONE[st.status]].text)}>
                            {TRACK_LABELS[st.status]}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="art-stage rounded-[18px] border border-dashed p-9 text-center">
                <ArtIcon kind="drives" size="xl" className="mx-auto" />
                <p className="mt-3 text-[15px] font-semibold text-white">No student drive trackers yet</p>
                <p className="mx-auto mt-1 max-w-[46ch] text-[13px] text-calm">As students mark Interested, Applied, or Selected on their Sponsorship Calendar, their funnel appears here.</p>
              </div>
            )}
          </Section>

          <Section title="Your institute’s custom drive notices" note="Pinned above the curated national calendar for your students">
            {d!.custom.length ? (
              <div className="grid gap-3 md:grid-cols-2">
                {d!.custom.map((c) => {
                  const comp = companyById(c.companyId);
                  return (
                    <div key={c.id} className="flex flex-col rounded-[16px] border border-border bg-surface p-4 shadow-[var(--lift)]">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3">
                          {comp ? (
                            <CompanyLogo id={comp.id} name={comp.name} short={comp.short} size="md" />
                          ) : (
                            <IconTile art="drives" size="md" />
                          )}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Pill tone={STATUS_TONE[c.status]}>{c.status.replace('_', ' ')}</Pill>
                            <Pill tone="slate">{c.programme}</Pill>
                          </div>
                        </div>
                        <button type="button" onClick={() => void remove(c.id, c.title)} className="rounded-lg p-1.5 text-calm hover:bg-primary hover:text-warning" aria-label={`Delete ${c.title}`}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <h3 className="mt-3 text-[15px] font-semibold text-white">{c.title}</h3>
                      <p className="mt-1 flex items-center gap-1.5 text-[12.5px] text-calm">
                        <Calendar size={13} />
                        {c.closesOn ? `Closes ${day(c.closesOn)}` : c.intake || 'Custom notice'}
                        {c.examOn ? ` · Exam ${day(c.examOn)}` : ''}
                      </p>
                      {c.eligibility && <p className="mt-1.5 text-[12.5px] text-calm">{c.eligibility}</p>}
                      {c.notes && <p className="mt-1 text-[12px] text-calm-faint">{c.notes}</p>}
                      <div className="mt-auto flex items-center justify-between border-t border-border pt-3 text-[12px]">
                        <span className="text-calm-faint">Posted by {c.author}</span>
                        {c.applyUrl && (
                          <a href={c.applyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-accent hover:underline">
                            Apply link <ExternalLink size={12} />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <Quiet>No custom drive notices posted yet. Students still see all 16 curated national maritime sponsorship windows.</Quiet>
            )}
          </Section>
        </>
      )}

      <AddDriveModal
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={() => { setAdding(false); void view.reload(); }}
      />
      <Stale problem={d ? view.problem : null} />
    </Shell>
  );
}

function AddDriveModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { on } = useInstitute();
  const toast = useToast();
  const save = useAction();
  const [companyId, setCompanyId] = useState('anglo-eastern');
  const [title, setTitle] = useState('');
  const [programme, setProgramme] = useState('DNS');
  const [intake, setIntake] = useState('Aug 2027 Batch');
  const [status, setStatus] = useState<DriveStatus>('open');
  const [closesOn, setClosesOn] = useState('');
  const [examOn, setExamOn] = useState('');
  const [eligibility, setEligibility] = useState('');
  const [applyUrl, setApplyUrl] = useState('');
  const [notes, setNotes] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save.run(async () => {
      await api.post(on('/teach/drives'), {
        companyId,
        title,
        programme,
        intake,
        status,
        closesOn: closesOn || null,
        examOn: examOn || null,
        eligibility,
        applyUrl: applyUrl.trim() || null,
        notes,
      });
      toast.success('Sponsorship drive notice posted.');
      setTitle('');
      setEligibility('');
      setApplyUrl('');
      setNotes('');
      onSaved();
    });
  };

  return (
    <Modal open={open} onClose={onClose} title="Post sponsorship drive notice">
      <form onSubmit={submit} className="space-y-3.5">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-[12.5px] font-medium text-calm">Company</span>
            <Select value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
              <option value="imu-cet">IMU-CET (National)</option>
              {COMPANIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              <option value="other">Other / Institute Campus</option>
            </Select>
          </label>
          <label className="block space-y-1">
            <span className="text-[12.5px] font-medium text-calm">Status</span>
            <Select value={status} onChange={(e) => setStatus(e.target.value as DriveStatus)}>
              <option value="open">Open now</option>
              <option value="closing_soon">Closing soon</option>
              <option value="upcoming">Upcoming</option>
              <option value="check_notice">Check notice</option>
              <option value="closed">Closed</option>
            </Select>
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-[12.5px] font-medium text-calm">Notice title</span>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Anglo-Eastern Aug Batch Form Open" required maxLength={180} />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-[12.5px] font-medium text-calm">Programme</span>
            <Input value={programme} onChange={(e) => setProgramme(e.target.value)} placeholder="DNS / B.Sc / GME" />
          </label>
          <label className="block space-y-1">
            <span className="text-[12.5px] font-medium text-calm">Intake</span>
            <Input value={intake} onChange={(e) => setIntake(e.target.value)} placeholder="Aug 2027 Batch" />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-[12.5px] font-medium text-calm">Last date to apply (optional)</span>
            <Input type="date" value={closesOn} onChange={(e) => setClosesOn(e.target.value)} />
          </label>
          <label className="block space-y-1">
            <span className="text-[12.5px] font-medium text-calm">Exam / drive date (optional)</span>
            <Input type="date" value={examOn} onChange={(e) => setExamOn(e.target.value)} />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-[12.5px] font-medium text-calm">Eligibility snapshot</span>
          <Input value={eligibility} onChange={(e) => setEligibility(e.target.value)} placeholder="PCM >= 65%, English >= 60%, IMU-CET rank" />
        </label>

        <label className="block space-y-1">
          <span className="text-[12.5px] font-medium text-calm">Official apply URL (optional)</span>
          <Input type="url" value={applyUrl} onChange={(e) => setApplyUrl(e.target.value)} placeholder="https://..." />
        </label>

        <label className="block space-y-1">
          <span className="text-[12.5px] font-medium text-calm">Instructions / notes</span>
          <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Documents needed, fee details, or institute guidance..." />
        </label>

        <Wrong>{save.problem}</Wrong>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.busy}>Publish notice</Button>
        </div>
      </form>
    </Modal>
  );
}
