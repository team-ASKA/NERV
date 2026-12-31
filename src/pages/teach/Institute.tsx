import { useState, type FormEvent } from 'react';
import type { TeachOverview } from '../../../shared/views';
import { FAIR_PLAY, type FairPlay } from '../../../shared/watch';
import { api } from '../../api/client';
import { useAction, useApi, type Answer } from '../../api/useApi';
import { LogList } from '../../components/LogList';
import { Shell } from '../../components/Shell';
import { PageTitle, Section, Stale, Wrong, mobile, pending } from '../../components/parts';
import { Button, Input, useToast } from '../../components/ui';
import { useInstitute } from '../../lib/institute';

export default function Institute() {
  const { on } = useInstitute();
  const answer = useApi<TeachOverview>(on('/teach/overview'));
  const d = answer.data;
  return (
    <Shell width="read" title="Institute">
      <PageTitle>{d?.institute.name ?? 'Institute'}</PageTitle>
      {pending(answer) ?? (
        <>
          <Section title="Your plan" note="Set by NERV. Ask us to change any of it.">
            <dl className="divide-y divide-border rounded-[16px] border border-border bg-surface px-4 text-[14px] shadow-[var(--lift)]">
              {([
                ['Places for students', `${d!.seats.used} of ${d!.seats.limit} taken`],
                ['Interviews a day, each student', String(d!.institute.dailySessions)],
                ['Interviews in the course, each student', String(d!.institute.totalSessions)],
                ['Active sign-ins, each student', '1 at a time'],
              ] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-6 py-3"><dt className="text-calm">{k}</dt><dd className="tnum font-medium text-white">{v}</dd></div>)}
            </dl>
          </Section>
          <MoodsSetting key={String(d!.institute.moods)} d={d!} answer={answer} />
          <SoundSetting key={String(d!.institute.keepSound)} d={d!} answer={answer} />
          <FairPlaySetting key={d!.institute.fairPlay} d={d!} answer={answer} />
          {d!.canManage && <Contact key={d!.institute.id} d={d!} answer={answer} />}
          {d!.canManage && <Section title="Record" note="What staff and students have done, newest first. Nobody can change it."><div className="rounded-[16px] border border-border bg-surface px-4 py-2 shadow-[var(--lift)]"><LogList path={on('/teach/log')} student={(id) => on(`/teach/students/${id}`)} /></div></Section>}
        </>
      )}
      <Stale problem={d ? answer.problem : null} />
    </Shell>
  );
}

function MoodsSetting({ d, answer }: { d: TeachOverview; answer: Answer<TeachOverview> }) {
  const { on } = useInstitute();
  const go = useAction();
  const toast = useToast();
  const yes = d.institute.moods;
  const change = () =>
    void go.run(async () => {
      await api.put(on('/teach/moods'), { on: !yes });
      await answer.reload();
      toast.success('Saved. It counts for interviews that begin from now on.');
    });
  return (
    <Section title="How students come across" note="The interviewer goes deeper when a student is keen, gives a hint when they are unsure, and slows down when they are nervous.">
      <div className="rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)]">
        <p className="text-[15px] font-medium text-white">{yes ? 'On. Each student can still switch it off for themselves.' : 'Off. The interviewer goes by the answers alone.'}</p>
        {d.canManage && <Button variant="secondary" className="mt-3" loading={go.busy} onClick={change}>{yes ? 'Turn it off for everyone' : 'Turn it on'}</Button>}
        <Wrong className="mt-2">{go.problem}</Wrong>
        <p className="mt-4 max-w-[64ch] text-[13px] leading-[1.55] text-calm">It is an estimate from the voice, the words and pauses, and the face if the camera is on, compared with how the same student usually is. It is often right and sometimes wrong, so it never changes a mark. The camera picture stays on the student’s device.</p>
      </div>
    </Section>
  );
}

function SoundSetting({ d, answer }: { d: TeachOverview; answer: Answer<TeachOverview> }) {
  const { on } = useInstitute();
  const go = useAction();
  const toast = useToast();
  const yes = d.institute.keepSound;
  const change = () =>
    void go.run(async () => {
      await api.put(on('/teach/sound'), { on: !yes });
      await answer.reload();
      toast.success(yes ? 'Off for interviews that begin from now on. What is kept goes after 30 days.' : 'On for interviews that begin from now on.');
    });
  return (
    <Section title="Hearing the answers" note="With this on, a report also has the student’s voice, so you can hear what a mark was given for.">
      <div className="rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)]">
        <p className="text-[15px] font-medium text-white">{yes ? 'On for full mocks and company rooms.' : 'Off. Reports have the written answers only.'}</p>
        {d.canManage && <Button variant="secondary" className="mt-3" loading={go.busy} onClick={change}>{yes ? 'Turn it off' : 'Turn it on'}</Button>}
        <Wrong className="mt-2">{go.problem}</Wrong>
        <p className="mt-4 max-w-[64ch] text-[13px] leading-[1.55] text-calm">The sound is deleted after 30 days, and a student can remove it from a report at any time. Each time a teacher listens is on the record. Video is never kept: many of your students may be under 18, and a face is not needed to judge an answer.</p>
      </div>
    </Section>
  );
}

const LEVEL: Record<FairPlay, { label: string; note: string }> = {
  off: { label: 'Off', note: 'Nothing is noticed.' },
  page: { label: 'The page', note: 'Leaving the page, another window in front, and pasted answers.' },
  mocks: { label: 'The page, and the camera in full mocks and company rooms', note: 'With the camera also: a second person, a face that is not in the picture, and long looks away.' },
  all: { label: 'The page and the camera, always', note: 'Daily drills and single rounds then ask for the camera too.' },
};

function FairPlaySetting({ d, answer }: { d: TeachOverview; answer: Answer<TeachOverview> }) {
  const { on } = useInstitute();
  const [level, setLevel] = useState(d.institute.fairPlay);
  const go = useAction();
  const toast = useToast();
  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      await api.put(on('/teach/fair-play'), { level });
      await answer.reload();
      toast.success('Saved. It counts for interviews that begin from now on.');
    });
  };
  return (
    <Section title="Fair play check" note="Students are told at once, and read the same notes in their report as you. No mark changes because of them.">
      <div className="rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)]">
        {d.canManage ? (
          <form onSubmit={save}>
            <fieldset className="space-y-1">
              <legend className="sr-only">What is checked during an interview</legend>
              {FAIR_PLAY.map((l) => (
                <label key={l} className="flex cursor-pointer gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-primary/60">
                  <input type="radio" name="fair-play" value={l} checked={level === l} onChange={() => setLevel(l)} className="mt-1 h-4 w-4 shrink-0 accent-accent" />
                  <span><span className="block text-[15px] font-medium text-white">{LEVEL[l].label}</span><span className="block text-[13px] leading-[1.5] text-calm">{LEVEL[l].note}</span></span>
                </label>
              ))}
            </fieldset>
            <Wrong className="mt-2">{go.problem}</Wrong>
            {level !== d.institute.fairPlay && <Button type="submit" variant="secondary" className="mt-3" loading={go.busy}>Save</Button>}
          </form>
        ) : <p className="text-[15px] font-medium text-white">{LEVEL[d.institute.fairPlay].label}</p>}
        <p className="mt-4 max-w-[64ch] text-[13px] leading-[1.55] text-calm">The camera picture is checked on the student’s own device. It is never sent or saved, and nobody is recognised by their face. The check notices the simple ways. It cannot notice an earphone, or a second phone beside the screen.</p>
      </div>
    </Section>
  );
}

function Contact({ d, answer }: { d: TeachOverview; answer: Answer<TeachOverview> }) {
  const { on } = useInstitute();
  const i = d.institute;
  const [form, setForm] = useState({ contactName: i.contactName, contactPhone: mobile(i.contactPhone), contactEmail: i.contactEmail });
  const go = useAction();
  const toast = useToast();
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const err = (field: string) => (go.field === field ? go.problem ?? undefined : undefined);
  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      await api.patch(on('/teach/institute'), form);
      await answer.reload();
      toast.success('Saved.');
    });
  };
  return (
    <Section title="Who we should talk to" note="For bills, changes and problems. Students do not see this.">
      <div className="rounded-[16px] border border-border bg-surface p-5 shadow-[var(--lift)]">
        <form onSubmit={save} className="max-w-md space-y-4">
          <Input label="Name" value={form.contactName} onChange={set('contactName')} maxLength={120} error={err('contactName')} />
          <Input label="Mobile number" type="tel" value={form.contactPhone} onChange={set('contactPhone')} maxLength={30} error={err('contactPhone')} />
          <Input label="Email" type="email" value={form.contactEmail} onChange={set('contactEmail')} maxLength={254} error={err('contactEmail')} />
          {!go.field && <Wrong>{go.problem}</Wrong>}
          <Button type="submit" variant="secondary" loading={go.busy}>Save</Button>
        </form>
      </div>
    </Section>
  );
}
