/** One student: what they need now, how they are doing, and everything on record. */
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { ActionResult, StudentDetail } from '../../../shared/views';
import { api } from '../../api/client';
import { useAction, useApi, type Answer } from '../../api/useApi';
import { LineChart } from '../../components/charts';
import { LinksOnce, type Links } from '../../components/LinksOnce';
import { logWords } from '../../components/logWords';
import { Shell } from '../../components/Shell';
import { Figures, PageTitle, Quiet, READY, ROUND, Rows, STANDING, IDEA, STANDING_ORDER, STATUS, Score, Section, Stale, Wrong, ago, day, due, kindOf, missingWords, mobile, moment, pending, plural, sentence, textLink } from '../../components/parts';
import { Badge, Button, Input, Menu, Modal, Textarea, useConfirm, useToast } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useInstitute } from '../../lib/institute';
import { useSession } from '../../session/SessionContext';
import { BatchSelect, CourseSelect, useBatches, useInstituteName } from './shared';

const CONSENT = { needed: 'Not agreed yet', self: 'Agreed, 18 or older', guardian_pending: 'Under 18, guardian’s form not confirmed', guardian_confirmed: 'Under 18, guardian’s form confirmed' };

export default function Student() {
  const { id = '' } = useParams();
  const { on } = useInstitute();
  const answer = useApi<StudentDetail>(on(`/teach/students/${id}`));
  const d = answer.data;
  return (
    <Shell width="read" title={d?.student.name ?? 'Student'}>
      {pending(answer) ?? <Content d={d!} answer={answer} />}
      <Stale problem={d ? answer.problem : null} />
    </Shell>
  );
}

function Content({ d, answer }: { d: StudentDetail; answer: Answer<StudentDetail> }) {
  const { student: s, stats } = d;
  const { on } = useInstitute();
  const { me } = useSession();
  const navigate = useNavigate();
  const institute = useInstituteName();
  const go = useAction();
  const ask = useConfirm();
  const toast = useToast();
  const [made, setMade] = useState<Links | null>(null);
  const [editing, setEditing] = useState(false);
  const [older, setOlder] = useState(false);
  const act = (action: string, said?: string) =>
    go.run(async () => {
      const r = await api.post<ActionResult>(on(`/teach/students/${s.id}/${action}`));
      if (r.joinCode || r.resetToken) setMade({ people: [{ ...s, joinCode: r.joinCode, resetToken: r.resetToken }], institute, hours: r.hours });
      else if (said) toast.success(said);
      await answer.reload();
    });
  const sure = async (title: string, body: ReactNode, action: string, run: () => Promise<unknown>, danger = false) => {
    if (await ask({ title, body, action, danger })) await run();
  };
  const device = (deviceId: string, action: 'approve' | 'remove') =>
    void go.run(async () => {
      await api.post(on(`/teach/students/${s.id}/devices/${deviceId}/${action}`));
      await answer.reload();
    });
  const name = s.name || s.request?.name || 'No name';
  const joined = s.status !== 'invited' && s.status !== 'requested';
  const back = { to: on('/teach/students'), label: 'Students' };

  if (s.erased) {
    return (
      <>
        <PageTitle back={back} note={s.batchName ?? undefined}>{name}</PageTitle>
        <p className="mt-4 max-w-[60ch] text-[15px] leading-[1.6] text-calm">Their name, what they said, their marks and their reports are erased, and their place is free. If they come back, add them as a new student.</p>
        <Happened d={d} name={name} />
      </>
    );
  }
  if (s.status === 'left') {
    const erase = () => sure(`Erase everything about ${name}?`, 'Their name, answers, marks and reports are deleted for good, and nobody can bring them back. Do this when they or their guardian ask for it.', 'Erase it', () => go.run(async () => {
      await api.delete(on(`/teach/students/${s.id}`));
      toast.success('Everything about them is erased.');
      navigate(back.to, { replace: true });
    }), true);
    return (
      <>
        <PageTitle back={back} actions={<>{(me?.role === 'owner' || me?.platformAdmin) && <Button variant="ghost" className="!text-danger" disabled={go.busy} onClick={() => void erase()}>Erase everything</Button>}<Button loading={go.busy} onClick={() => void act('restore', `${name} is back.`)}>Bring back</Button></>}>{name}</PageTitle>
        <Wrong className="mt-3">{go.problem}</Wrong>
        <p className="mt-4 max-w-[60ch] text-[15px] leading-[1.6] text-calm">Marked as left, so they cannot practise here. Their interviews and topics are kept, and show again when you bring them back.</p>
        {s.notes && <Section title="Your notes"><p className="max-w-[70ch] whitespace-pre-wrap text-[14px] leading-[1.6]">{s.notes}</p></Section>}
        <Details s={s} />
        <Happened d={d} name={name} />
      </>
    );
  }

  const scored = d.interviews.filter((i) => i.percent !== null).reverse();
  const waiting = d.devices.filter((x) => x.status === 'pending');
  const shown = older ? d.interviews : d.interviews.slice(0, 8);

  return (
    <>
      <PageTitle
        back={back}
        note={[s.batchName ?? 'No batch', s.week && `week ${s.week}`, s.effectiveCourse, s.rollNo && `roll ${s.rollNo}`].filter(Boolean).join(', ')}
        actions={
          <>
            {s.status !== 'active' && <Badge variant="outline">{STATUS[s.status]}</Badge>}
            {s.status !== 'requested' && <Button variant="secondary" onClick={() => setEditing(true)}>Edit</Button>}
            <Menu label="More" items={[
              s.status === 'invited' && { label: 'Make a new join link', onSelect: () => void act('invite') },
              joined && { label: 'Make a password link', onSelect: () => void act('reset-password') },
              joined && { label: 'Sign out everywhere', onSelect: () => void act('sign-out', 'Signed out everywhere.') },
              s.consent !== 'needed' && joined && { label: 'Ask for consent again', onSelect: () => void sure('Ask for consent again?', 'They cannot practise until they have agreed again. Use this when their age was entered wrongly.', 'Ask again', () => act('reset-consent')) },
              s.status === 'active' && { label: 'Pause', onSelect: () => void sure(`Pause ${name}?`, 'They are signed out and cannot practise until you resume them. Nothing is deleted.', 'Pause', () => act('pause')) },
              s.status === 'paused' && { label: 'Resume', onSelect: () => void act('resume') },
              (s.status === 'active' || s.status === 'paused' || s.status === 'invited') && { label: 'Mark as left', danger: true, onSelect: () => void sure(`Mark ${name} as left?`, 'They lose access here and free their place. You can bring them back later.', 'Mark as left', () => act('leave'), true) },
            ]} />
          </>
        }
      >
        {name}
      </PageTitle>
      <Wrong className="mt-3">{go.problem}</Wrong>

      {/* What is waiting for the teacher comes before everything else. */}
      {s.status === 'requested' && s.request && (
        <Now title="Asked to join" action={<><Button loading={go.busy} onClick={() => void act('approve', `${name} can start.`)}>Let them in</Button><Button variant="ghost" disabled={go.busy} onClick={() => void sure(`Turn down ${name}?`, 'Their request is removed, and so is the account they made for it.', 'Turn down', () => act('reject'), true)}>Turn down</Button></>}>
          {[s.request.name, mobile(s.request.phone), s.request.email, s.request.rollNo && `roll ${s.request.rollNo}`].filter(Boolean).join(', ')}. {s.request.listed ? 'This matches someone on your list.' : 'This person was not on your list. Check that you know them.'}
        </Now>
      )}
      {s.consent === 'guardian_pending' && (
        <Now title="Under 18" action={<Button loading={go.busy} onClick={() => void sure('Do you have the signed form?', `Confirm only when you have the form signed by ${s.guardianName ?? 'their guardian'}.`, 'I have it', () => act('confirm-guardian', `${name} can start.`))}>Confirm the form</Button>}>
          {s.guardianName ?? 'Their guardian'}{s.guardianContact && ` (${s.guardianContact})`} has to sign the permission form before {name} can practise.
        </Now>
      )}
      {waiting.map((x) => (
        <Now key={x.id} title="A new device" action={<><Button loading={go.busy} onClick={() => device(x.id, 'approve')}>Approve it</Button><Button variant="ghost" disabled={go.busy} onClick={() => device(x.id, 'remove')}>Refuse</Button></>}>
          {x.label}, {ago(x.createdAt).toLowerCase()}. Approving it stops the oldest device they use now. Ask them first if it is really their phone.
        </Now>
      ))}

      <Figures className="settle settle-1 mt-6" items={[
        { label: 'Average score', value: stats.average === null ? 'None yet' : `${stats.average}%`, note: 'Last five interviews' },
        { label: 'Interviews', value: stats.sessions },
        { label: 'Written test', value: stats.written.last === null ? 'None yet' : `${stats.written.last}%`, note: stats.written.done > 1 ? `Best ${stats.written.best}%, ${stats.written.done} papers` : 'Latest full paper' },
        { label: 'Last active', value: <span className="text-[18px]">{ago(stats.lastActiveAt)}</span> },
      ]} />
      <p className="mt-5 max-w-[66ch] text-[15px] leading-[1.55]"><span className={cn('font-semibold', READY[stats.ready.state].className)}>{READY[stats.ready.state].label}.</span> <span className="text-calm">{stats.ready.state === 'ready' ? 'Practice here is going well, with nothing unsafe left open. It is your judgement that counts, and the company’s.' : stats.ready.state === 'early' ? 'NERV says something after three interviews.' : `Still missing: ${missingWords(stats.ready.missing)}.`}{stats.ready.change !== null && ` The last five interviews are ${stats.ready.change === 0 ? 'level with' : `${Math.abs(stats.ready.change)} points ${stats.ready.change > 0 ? 'above' : 'below'}`} the five before.`}</span></p>
      {stats.safetyFlags > 0 && <p className="mt-4 border-l-2 border-danger pl-3 text-[14px]">{plural(stats.safetyFlags, 'unsafe answer has', 'unsafe answers have')} not been put right yet. Look at the interviews marked unsafe below.</p>}

      <Notes key={s.notes} id={s.id} notes={s.notes} answer={answer} />

      <Section title="Interviews">
        {scored.length > 2 && <LineChart className="mb-5" name="Interview score" max={100} height={170} format={(v) => `${Math.round(v)}%`} points={scored.map((i) => ({ key: i.id, label: day(i.date), value: i.percent!, marked: i.benchmark, note: i.benchmark ? 'progress test' : kindOf(i.kind, i.company) }))} />}
        {d.interviews.length ? (
          <>
            <Rows>
              {shown.map((i) => (
                <li key={i.id}>
                  <Link to={on(`/teach/reports/${i.id}`)} className="flex items-center justify-between gap-4 py-3 hover:bg-white/[0.03]">
                    <span>
                      <span className="block text-[15px]">{kindOf(i.kind, i.company)}{i.benchmark && ', progress test'}</span>
                      <span className="block text-[13px] text-calm">{day(i.date)}, {plural(i.answered, 'answer')}{i.comments > 0 && `, ${plural(i.comments, 'comment')}`}{i.unsafe > 0 && <span className="text-danger">, {i.unsafe} unsafe</span>}{i.fairPlay === 'look' && <span className="text-warning">, look at fair play</span>}</span>
                    </span>
                    <Score of={i} />
                  </Link>
                </li>
              ))}
            </Rows>
            {d.interviews.length > 8 && <button type="button" className={`${textLink} mt-3`} onClick={() => setOlder((v) => !v)}>{older ? 'Show fewer' : `Show all ${d.interviews.length}`}</button>}
          </>
        ) : <Quiet>None yet.</Quiet>}
      </Section>

      {d.tests.length > 0 && (
        <Section title="Written tests">
          <Rows>
            {d.tests.slice(0, 10).map((t) => (
              <li key={t.id}>
                <Link to={on(`/teach/tests/${t.id}`)} className="flex items-center justify-between gap-4 py-3 hover:bg-white/[0.03]">
                  <span><span className="block text-[15px]">{t.name}{t.kind === 'test' && ', one subject'}</span><span className="tnum block text-[13px] text-calm">{day(t.date)}, {t.answered} of {t.size} answered</span></span>
                  <span className="tnum shrink-0 text-[15px] font-semibold">{t.percent === null ? '' : `${t.percent}%`}</span>
                </Link>
              </li>
            ))}
          </Rows>
        </Section>
      )}

      {d.mind && (
        <Section title="What NERV has learned" note={`Worked out by an AI from ${plural(d.mind.answers, 'answer')}, last ${ago(d.mind.at).toLowerCase()}. The next interviews go by it. It can be wrong, and it never changes a mark.`}>
          {d.mind.brief && <p className="max-w-[66ch] text-[15px] leading-[1.55]"><span className="text-calm">What the interviewer is told: </span>{d.mind.brief}</p>}
          {d.mind.habits.length > 0 && <p className="mt-2 max-w-[66ch] text-[14px] leading-[1.55] text-calm">How they answer: {d.mind.habits.map((h) => h.text).join('; ')}.</p>}
          {d.ideas.some((i) => i.state !== 'solid') && (
            <Rows className="mt-4">
              {d.ideas.filter((i) => i.state !== 'solid').slice(0, 8).map((i) => (
                <li key={i.id} className="py-3 text-[14px] leading-[1.5]">
                  <span className="text-[15px] font-medium">{sentence(i.name)}</span> <span className={IDEA[i.state].className}>{IDEA[i.state].label.toLowerCase()}</span>
                  <span className="block text-calm">Told to them: {i.note}{i.quote && <> They said: “{i.quote}”</>}</span>
                </li>
              ))}
            </Rows>
          )}
        </Section>
      )}

      <Section title="Interview topics"  note="A topic needs three answers before it is judged.">
        {STANDING_ORDER.map((k) => {
          const topics = d.topics.filter((t) => t.standing === k);
          if (!topics.length) return null;
          return (
            <details key={k} open={k === 'weak'} className="border-t border-white/10 last:border-b">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3 text-[15px] font-medium"><span className={STANDING[k].className}>{STANDING[k].label}</span><span className="tnum text-[14px] font-normal text-calm">{topics.length}</span></summary>
              <ul className="pb-3 text-[14px]">{topics.map((t) => <li key={t.id} className="flex justify-between gap-4 py-1.5"><span>{sentence(t.name)}<span className="text-calm-faint">{t.safety && ' (safety)'}, {ROUND[t.round].toLowerCase()}</span></span><span className="tnum shrink-0 text-calm">{t.attempts > 0 ? `${plural(t.attempts, 'answer')}${t.lastMark === null ? '' : `, last ${t.lastMark} of 4`}` : t.read ? 'Lesson read' : ''}</span></li>)}</ul>
            </details>
          );
        })}
      </Section>

      {d.assignments.length > 0 && (
        <Section title="Assignments">
          <Rows>{d.assignments.map((a) => { const w = due(a.dueOn); return <li key={a.id} className="flex justify-between gap-4 py-3 text-[14px]"><span className="text-[15px]">{a.title}</span><span className={cn('shrink-0', a.doneAt ? 'text-success' : w.late ? 'text-warning' : 'text-calm')}>{a.doneAt ? `Done ${ago(a.doneAt).toLowerCase()}` : w.text}</span></li>; })}</Rows>
        </Section>
      )}

      <Details s={s} edit={s.status === 'requested' ? undefined : () => setEditing(true)} />

      {joined && (
        <Section title="Devices" note={d.signedIn.length ? `Signed in now: ${d.signedIn.map((x) => x.what).join('; ')}.` : 'Not signed in anywhere now.'}>
          {d.devices.length ? (
            <Rows>
              {d.devices.map((x) => (
                <li key={x.id} className="flex items-center justify-between gap-4 py-3">
                  <span><span className="block text-[15px]">{x.label}</span><span className="block text-[13px] text-calm">{{ active: 'Registered', pending: 'Waiting for you', revoked: 'Removed' }[x.status]}, last used {ago(x.lastSeenAt, 'never').toLowerCase()}</span></span>
                  {x.status === 'active' ? <Button size="sm" variant="ghost" disabled={go.busy} onClick={() => void sure('Remove this device?', 'It stops working at once. The next device they sign in on takes its place.', 'Remove', async () => device(x.id, 'remove'))}>Remove</Button>
                    : <Button size="sm" variant="ghost" disabled={go.busy} onClick={() => device(x.id, 'approve')}>Approve</Button>}
                </li>
              ))}
            </Rows>
          ) : <Quiet>None registered yet.</Quiet>}
        </Section>
      )}

      <Happened d={d} name={name} />

      {editing && <Edit d={d} onClose={() => setEditing(false)} onSaved={async () => { setEditing(false); await answer.reload(); }} />}
      <LinksOnce made={made} onClose={() => setMade(null)} />
    </>
  );
}

const Details = ({ s, edit }: { s: StudentDetail['student']; edit?: () => void }) => (
  <Section title="Details" action={edit && <button type="button" className={textLink} onClick={edit}>Edit</button>}>
    <dl className="divide-y divide-white/10 border-y border-white/10 text-[14px]">
      {([['Mobile', mobile(s.phone)], ['Email', s.email], ['Added', day(s.addedAt)], ['Joined', s.joinedAt ? day(s.joinedAt) : null], ['Consent', s.consentAt ? `${CONSENT[s.consent]}, ${day(s.consentAt)}` : CONSENT[s.consent]], ['Guardian', [s.guardianName, mobile(s.guardianContact)].filter(Boolean).join(', ')]] as const).map(([k, v]) => v && <div key={k} className="flex justify-between gap-6 py-2.5"><dt className="text-calm">{k}</dt><dd className="break-words text-right">{v}</dd></div>)}
    </dl>
  </Section>
);

const Happened = ({ d, name }: { d: StudentDetail; name: string }) =>
  d.timeline.length > 0 && (
    <Section title="What has happened">
      <ol className="space-y-2.5 text-[14px]">{d.timeline.map((e, i) => <li key={i} className="flex flex-wrap gap-x-3"><time className="tnum w-36 shrink-0 text-calm-faint" dateTime={e.at}>{moment(e.at)}</time><span className="min-w-0 flex-1 basis-56 text-white/90">{e.by || 'NERV'} {logWords({ ...e, about: name })}</span></li>)}</ol>
    </Section>
  );

const Now = ({ title, children, action }: { title: string; children: ReactNode; action: ReactNode }) => (
  <div className="stage settle settle-1 mt-5 rounded-[14px] p-5">
    <h2 className="text-[16px] font-semibold">{title}</h2>
    <p className="mt-1 max-w-[64ch] text-[14px] leading-[1.55] text-calm">{children}</p>
    <div className="mt-4 flex flex-wrap gap-2">{action}</div>
  </div>
);

function Notes({ id, notes, answer }: { id: string; notes: string; answer: Answer<StudentDetail> }) {
  const { on } = useInstitute();
  const [text, setText] = useState(notes);
  const go = useAction();
  const save = () => void go.run(async () => {
    await api.patch(on(`/teach/students/${id}`), { notes: text });
    answer.set((d) => ({ ...d, student: { ...d.student, notes: text.trim() } }));
  });
  return (
    <Section title="Your notes" note="Only staff see these.">
      <Textarea aria-label="Notes about this student" value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} rows={text ? 4 : 2} className="!min-h-[60px]" placeholder="For example: nervous speaker, father sails with a shipping company" />
      <Wrong>{go.problem}</Wrong>
      {text !== notes && <Button size="sm" className="mt-2" loading={go.busy} onClick={save}>Save the notes</Button>}
    </Section>
  );
}

function Edit({ d: { student: s }, onClose, onSaved }: { d: StudentDetail; onClose: () => void; onSaved: () => Promise<void> }) {
  const { on } = useInstitute();
  const batches = useBatches();
  const go = useAction();
  const [form, setForm] = useState({ name: s.name || s.request?.name || '', phone: mobile(s.phone), email: s.email ?? '', rollNo: s.rollNo, batchId: s.batchId ?? '', course: s.course ?? '', guardianName: s.guardianName ?? '', guardianContact: mobile(s.guardianContact) });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const err = (field: string) => (go.field === field ? go.problem ?? undefined : undefined);
  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      await api.patch(on(`/teach/students/${s.id}`), { ...form, batchId: form.batchId || null, course: form.course || null });
      await onSaved();
    });
  };
  return (
    <Modal open onClose={onClose} title={`Edit ${s.name || 'student'}`}>
      <form onSubmit={save} className="space-y-4">
        <Input label="Full name" value={form.name} onChange={set('name')} required minLength={2} maxLength={120} error={err('name')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Mobile number" type="tel" value={form.phone} onChange={set('phone')} maxLength={30} error={err('phone')} />
          <Input label="Email" type="email" value={form.email} onChange={set('email')} maxLength={254} error={err('email')} />
          <Input label="Roll number" value={form.rollNo} onChange={set('rollNo')} maxLength={40} error={err('rollNo')} />
          <BatchSelect label="Batch" none={batches.data?.canEdit === false ? undefined : 'No batch'} batches={batches.data?.batches} value={form.batchId} onChange={set('batchId')} error={err('batchId')} />
          <CourseSelect label="Course" none="The same as the batch" value={form.course} onChange={set('course')} error={err('course')} />
        </div>
        <div className="grid gap-4 border-t border-white/10 pt-4 sm:grid-cols-2">
          <Input label="Guardian’s name" value={form.guardianName} onChange={set('guardianName')} maxLength={120} />
          <Input label="Guardian’s number or email" value={form.guardianContact} onChange={set('guardianContact')} maxLength={120} />
        </div>
        <p className="text-[13px] text-calm">A new number or email is also how they sign in from now on.</p>
        {!['name', 'phone', 'email', 'rollNo', 'batchId', 'course'].includes(go.field ?? '') && <Wrong>{go.problem}</Wrong>}
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={go.busy}>Save</Button></div>
      </form>
    </Modal>
  );
}
