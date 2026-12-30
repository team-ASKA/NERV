/** A marked interview, as the student and the teacher both read it. */
import { useState, type FormEvent, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { MARK_LABELS, enoughAnswers } from '../../shared/learning';
import type { ReportAnswer, ReportView } from '../../shared/views';
import { cn } from '../lib/cn';
import { useAction } from '../api/useApi';
import { Across, Steps } from './Across';
import { FairPlay, onCamera } from './FairPlay';
import { Before, Hear, Said } from './Proof';
import { PANEL } from '../../shared/panel';
import { LinkButton, Meter, ROUND, Rows, Section, Stage, Wrong, day, kindOf, lower, markColour, markWord, sentence } from './parts';
import { Button, Input, Select } from './ui';

export interface Correction {
  mark: number;
  reason: string;
  unsafe: boolean;
}

export function ReportBody({ report: r, soundPath, onCorrect, onRestore, onLooked, onForgetSound, children }: {
  report: ReportView;
  /** Where the recording of an answer is read from. */
  soundPath: (soundId: string) => string;
  /** A student may remove the recordings of this interview. */
  onForgetSound?: () => void;
  /** Only teachers may change a mark. */
  onCorrect?: (answerId: string, c: Correction) => Promise<unknown>;
  onRestore?: (answerId: string) => Promise<unknown>;
  /** A teacher has looked at what the fair play check noticed. */
  onLooked?: () => Promise<unknown>;
  /** Shown under the summary: comments. */
  children?: ReactNode;
}) {
  const teacher = Boolean(onCorrect);
  const change = r.previous && r.percent !== null ? r.percent - r.previous.percent : null;
  const asked = r.rounds.reduce((n, x) => n + x.asked, 0);
  const short = r.percent === null;
  const unsafe = r.answers.filter((a) => a.unsafe).length;
  const { faced } = onCamera(r.fairPlay);
  return (
    <article>
      <Stage className="mt-6">
        <p className="text-[14px] text-calm">
          {[kindOf(r.kind, r.company), r.week && `week ${r.week}`, r.benchmark && 'progress test', day(r.date), `${r.minutes} min`].filter(Boolean).join(', ')}
        </p>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <p className={cn('font-montserrat font-bold leading-none tracking-[-0.03em]', short ? 'text-[32px]' : 'text-[52px]')}>{short ? 'Too short for a score' : `${r.percent}%`}</p>
          {r.band && <p className="text-[18px] font-semibold">{r.band}</p>}
          {change !== null && <p className="text-[14px] text-calm">{change === 0 ? 'The same as' : `${Math.abs(change)} points ${change > 0 ? 'up from' : 'down from'}`} {teacher ? 'the' : 'your'} last {r.kind === 'panel' ? 'company room' : lower(kindOf(r.kind))}</p>}
        </div>
        {short && <p className="mt-3 max-w-[64ch] text-[15px] leading-[1.6] text-calm">{teacher ? 'They' : 'You'} answered {r.answers.length} of {asked} questions. With {enoughAnswers(asked)} or more there is a score, and only then it counts for {teacher ? 'their' : 'your'} average{teacher ? '' : ' and your progress'}.</p>}
        {r.summary && <p className="mt-4 max-w-[64ch] text-[15px] leading-[1.6] text-white/90">{r.summary}</p>}
        {r.answers.some((a) => a.corrected) && <p className="mt-3 text-[14px] text-calm">A teacher has changed a mark since this summary was written. The score above includes the change.</p>}
        {unsafe > 0 && (
          <p className="mt-4 max-w-[64ch] border-l-2 border-danger pl-3 text-[14px] leading-[1.5]">
            {unsafe === 1 ? 'One answer described something unsafe.' : `${unsafe} answers described something unsafe.`} {teacher ? `Talk about ${unsafe === 1 ? 'it' : 'these'} first.` : `Fix ${unsafe === 1 ? 'it' : 'these'} before anything else.`}
          </p>
        )}
        {teacher && r.fairPlay?.state === 'look' && <p className="mt-4 max-w-[64ch] border-l-2 border-warning pl-3 text-[14px] leading-[1.5]">The fair play check noticed something that is worth a question. It is further down.</p>}
      </Stage>
      {children}

      {r.priorities.length > 0 && (
        <Section title="What to work on next">
          <Rows>
            {r.priorities.map((p, i) => (
              <li key={p.topicId} className="flex flex-wrap items-start justify-between gap-3 py-4">
                <div className="flex min-w-0 flex-1 basis-64 gap-3">
                  <span className="tnum text-[15px] font-semibold text-calm">{i + 1}</span>
                  <div>
                    <p className="text-[15px] font-semibold">{sentence(p.topic)}</p>
                    <p className="mt-1 max-w-[60ch] text-[14px] leading-[1.55] text-calm">{p.action}</p>
                  </div>
                </div>
                {!teacher && (
                  <span className="flex gap-2 print:hidden">
                    <LinkButton size="sm" variant="ghost" to={`/lessons/${encodeURIComponent(p.topicId)}`}>Lesson</LinkButton>
                    <LinkButton size="sm" variant="secondary" to={`/practice?topic=${encodeURIComponent(p.topicId)}`}>Practise</LinkButton>
                  </span>
                )}
              </li>
            ))}
          </Rows>
        </Section>
      )}

      <Section title="Round by round">
        <Rows>
          {r.rounds.map((x) => (
            <li key={x.round} className="grid gap-2 py-3.5 sm:grid-cols-2 sm:items-center">
              <div>
                <p className="text-[15px]">{x.round === 'panel' ? x.title : ROUND[x.round]}</p>
                <p className="tnum text-[13px] text-calm">{x.answered} of {x.asked} questions answered</p>
              </div>
              {x.answered ? <Meter percent={x.percent} label={ROUND[x.round]} /> : <p className="text-[14px] text-calm sm:text-right">Not reached</p>}
            </li>
          ))}
        </Rows>
      </Section>

      {(r.strengths.length > 0 || r.communication || faced !== null) && (
        <Section title="What went well">
          {r.strengths.length > 0 && <ul className="max-w-[64ch] list-disc space-y-1.5 pl-5 text-[15px] leading-[1.55] text-white/90 marker:text-calm-faint">{r.strengths.map((s) => <li key={s}>{s}</li>)}</ul>}
          {r.communication && <p className="mt-4 max-w-[64ch] text-[15px] leading-[1.55] text-white/90"><span className="font-semibold text-white">How {teacher ? 'they' : 'you'} spoke. </span>{r.communication}</p>}
          {faced !== null && (
            <p className="mt-4 max-w-[64ch] text-[15px] leading-[1.55] text-white/90">
              <span className="font-semibold text-white">Eye contact. </span>
              {teacher ? 'They' : 'You'} faced the screen for {faced}% of the time when the camera could see {teacher ? 'them' : 'you'}. {faced >= 80 ? 'A panel notices that, and likes it.' : faced >= 60 ? 'Look at the interviewer a little more, most of all while speaking.' : 'Look at the interviewer while speaking. A panel takes it as a sign of confidence.'}
            </p>
          )}
        </Section>
      )}

      <Across report={r} teacher={teacher} />

      {r.fairPlay && <FairPlay f={r.fairPlay} teacher={teacher} onLooked={onLooked} />}

      <Section title={teacher ? 'Answers' : 'Your answers'} note={[r.answers.some((a) => a.quote) && `The words that decided a mark are lit up. If a mark looks wrong, ${teacher ? 'change it below the answer' : 'ask your teacher to look at it'}.`, !short && r.answers.length < asked && 'Questions that were not reached or not answered are left out of the score.'].filter(Boolean).join(' ') || undefined}>
        <Rows>{r.answers.map((a, i) => <Answer key={a.id} a={a} at={i + 1} open={r.kind === 'retake'} soundPath={soundPath} onCorrect={onCorrect} onRestore={onRestore} />)}</Rows>
      </Section>

      {onForgetSound && r.answers.some((a) => a.sounds.length > 0) && (
        <p className="mt-6 max-w-[64ch] text-[14px] leading-[1.55] text-calm print:hidden">Your voice is kept for 30 days after the interview. <button type="button" onClick={onForgetSound} className="rounded text-white underline underline-offset-4">Remove the recordings now</button></p>
      )}

      <p className="mt-6 max-w-[64ch] text-[13px] leading-[1.55] text-calm-faint">
        Marks run from 0 to 4. They are given by AI against marking points that a person approved, and {teacher ? 'you' : 'your teacher'} can change them. This is practice feedback. It does not predict whether any company will select {teacher ? 'someone' : 'you'}.
      </p>
    </article>
  );
}

function Answer({ a, at, open, soundPath, onCorrect, onRestore }: { a: ReportAnswer; at: number; open: boolean; soundPath: (soundId: string) => string; onCorrect?: (id: string, c: Correction) => Promise<unknown>; onRestore?: (id: string) => Promise<unknown> }) {
  return (
    <li>
      <details className="group" open={open || a.unsafe || undefined}>
        <summary className="flex cursor-pointer list-none items-start justify-between gap-4 py-4">
          <span className="min-w-0">
            <span className="block text-[15px] font-medium leading-[1.45]">{a.question}</span>
            <span className="mt-0.5 block text-[13px] text-calm">{at}. {sentence(a.topic)}, asked by {PANEL[a.by].name}</span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <span className={cn('tnum text-right text-[14px] font-semibold', markColour(a.mark))}>{a.mark === null ? 'Not marked' : <>{a.mark}/4<span className="hidden sm:inline"> {markWord(a)}</span></>}</span>
            <ChevronDown size={16} className="text-calm transition-transform group-open:rotate-180 print:hidden" aria-hidden />
          </span>
        </summary>
        <div className={cn('space-y-4', a.before ? 'max-w-[84ch]' : 'max-w-[66ch]', 'pb-6 text-[15px] leading-[1.6]')}>
          {a.before ? <Before a={a} teacher={Boolean(onCorrect)} /> : <Part title={onCorrect ? 'What was said' : 'What you said'}><Said answer={a.answer} quote={a.quote} /></Part>}
          {a.sounds.map((x, i) => <Hear key={x.id} path={soundPath(x.id)} ms={x.ms} cut={x.cut} label={i ? `Hear part ${i + 1}` : onCorrect ? 'Hear this answer' : 'Hear yourself'} />)}
          {a.steps.length > 0 && <Part title={onCorrect ? 'How it came across' : 'How you came across'}><Steps steps={a.steps} by={a.by} /></Part>}
          {a.reason && <Part title={a.corrected ? 'Why this mark (changed by a teacher)' : 'Why this mark'}><p className="text-white/90">{a.reason}</p></Part>}
          {a.better && <Part title="A better answer" className="border-l-2 border-white/30 pl-4"><p>{a.better}</p></Part>}
          {onCorrect && <Correct a={a} onCorrect={onCorrect} onRestore={onRestore} />}
        </div>
      </details>
    </li>
  );
}

const Part = ({ title, className, children }: { title: string; className?: string; children: ReactNode }) => (
  <div className={className}>
    <h3 className="text-[13px] font-semibold text-calm">{title}</h3>
    <div className="mt-0.5">{children}</div>
  </div>
);

function Correct({ a, onCorrect, onRestore }: { a: ReportAnswer; onCorrect: (id: string, c: Correction) => Promise<unknown>; onRestore?: (id: string) => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [mark, setMark] = useState(String(a.mark ?? 2));
  const [reason, setReason] = useState('');
  const [unsafe, setUnsafe] = useState(a.unsafe);
  const go = useAction();
  const begin = () => {
    setMark(String(a.mark ?? 2));
    setUnsafe(a.unsafe);
    setOpen(true);
  };
  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Button size="sm" variant="secondary" onClick={begin}>Change this mark</Button>
        {a.corrected && onRestore && <Button size="sm" variant="ghost" loading={go.busy} onClick={() => void go.run(() => onRestore(a.id))}>Go back to the AI’s mark</Button>}
        <Wrong>{go.problem}</Wrong>
      </div>
    );
  }
  const save = (e: FormEvent) => {
    e.preventDefault();
    void go.run(async () => {
      await onCorrect(a.id, { mark: Number(mark), reason, unsafe });
      setOpen(false);
      setReason('');
    });
  };
  return (
    <form onSubmit={save} className="space-y-3 rounded-lg border border-border-strong p-4 print:hidden">
      <Select label="Mark" value={mark} onChange={(e) => setMark(e.target.value)}>{MARK_LABELS.map((l, i) => <option key={l} value={i}>{i}: {l}</option>)}</Select>
      <Input label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} required minLength={4} maxLength={600} hint="The student reads this." autoFocus />
      <label className="flex items-center gap-2.5 text-[14px]"><input type="checkbox" className="h-4 w-4 accent-accent" checked={unsafe} onChange={(e) => setUnsafe(e.target.checked)} />The answer describes something unsafe</label>
      <Wrong>{go.problem}</Wrong>
      <div className="flex gap-2"><Button type="submit" size="sm" loading={go.busy}>Save the mark</Button><Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
    </form>
  );
}
