/** A marked interview, as the student and the teacher both read it. */
import { useState, type FormEvent, type ReactNode } from 'react';
import { Activity, AlertTriangle, CheckCircle2, ChevronDown, ClipboardCheck, Eye, MessageSquareQuote, ShieldAlert, Sparkles, UserRound } from 'lucide-react';
import { MARK_LABELS, enoughAnswers } from '../../shared/learning';
import type { ReportAnswer, ReportView } from '../../shared/views';
import { cn } from '../lib/cn';
import { useAction } from '../api/useApi';
import { Across, Steps } from './Across';
import { FairPlay, onCamera } from './FairPlay';
import { Before, Hear, Said } from './Proof';
import { PANEL } from '../../shared/panel';
import { LinkButton, ROUND, Section, Stage, Wrong, day, kindOf, lower, markWord, sentence } from './parts';
import { IconTile, Pill, ROUND_META, RadialRing, SegmentedBar, TONE, type Tone } from './visual';
import { Button, Input, Select } from './ui';

export interface Correction {
  mark: number;
  reason: string;
  unsafe: boolean;
}

function markTone(a: ReportAnswer): Tone {
  if (a.unsafe) return 'rose';
  if (a.mark === null) return 'slate';
  if (a.mark >= 4) return 'emerald';
  if (a.mark === 3) return 'blue';
  if (a.mark === 2) return 'amber';
  return 'rose';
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
  const scoreTone: Tone = short ? 'slate' : r.percent! >= 70 ? 'emerald' : r.percent! >= 50 ? 'blue' : 'amber';

  return (
    <article>
      <Stage className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Pill tone="violet">{kindOf(r.kind, r.company)}</Pill>
              {r.week && <Pill tone="slate" className="tnum">Week {r.week}</Pill>}
              {r.benchmark && <Pill tone="blue">Progress test</Pill>}
              <span className="tnum text-[13px] text-calm">{day(r.date)} · {r.minutes} min</span>
            </div>
            <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <p className={cn('font-montserrat font-bold leading-none tracking-[-0.03em]', short ? 'text-[28px]' : 'text-[46px]')}>
                {short ? 'Too short for a score' : `${r.percent}%`}
              </p>
              {r.band && <Pill tone={scoreTone} className="text-[13px] font-semibold">{r.band}</Pill>}
              {change !== null && (
                <p className="text-[13.5px] text-calm">
                  {change === 0 ? 'The same as' : `${Math.abs(change)} pts ${change > 0 ? 'up from' : 'down from'}`} {teacher ? 'the' : 'your'} last {r.kind === 'panel' ? 'company room' : lower(kindOf(r.kind))}
                </p>
              )}
            </div>
          </div>
          {!short && (
            <RadialRing
              value={r.percent!}
              max={100}
              size={82}
              stroke={7.5}
              tone={scoreTone}
              center={<span className="text-[18px]">{r.percent}%</span>}
              label="Overall interview score"
            />
          )}
        </div>
        {short && <p className="mt-3 max-w-[64ch] text-[14.5px] leading-[1.6] text-calm">{teacher ? 'They' : 'You'} answered {r.answers.length} of {asked} questions. With {enoughAnswers(asked)} or more there is a score, and only then it counts for {teacher ? 'their' : 'your'} average{teacher ? '' : ' and your progress'}.</p>}
        {r.summary && <p className="mt-4 max-w-[64ch] text-[15px] leading-[1.6] text-white/90">{r.summary}</p>}
        {r.answers.some((a) => a.corrected) && <p className="mt-3 text-[13.5px] text-calm">A teacher has changed a mark since this summary was written. The score above includes the change.</p>}
        {unsafe > 0 && (
          <div className="mt-4 flex items-start gap-2.5 rounded-[12px] border border-[rgb(var(--edge-rose))] bg-[rgb(var(--tint-rose))]/55 px-3.5 py-3 text-[14px] leading-[1.5] text-white">
            <ShieldAlert size={17} className="mt-0.5 shrink-0 text-[rgb(var(--hue-rose))]" aria-hidden />
            <p>{unsafe === 1 ? 'One answer described something unsafe.' : `${unsafe} answers described something unsafe.`} {teacher ? `Talk about ${unsafe === 1 ? 'it' : 'these'} first.` : `Fix ${unsafe === 1 ? 'it' : 'these'} before anything else.`}</p>
          </div>
        )}
        {teacher && r.fairPlay?.state === 'look' && (
          <div className="mt-4 flex items-start gap-2.5 rounded-[12px] border border-[rgb(var(--edge-amber))] bg-[rgb(var(--tint-amber))]/50 px-3.5 py-3 text-[14px] leading-[1.5] text-white">
            <AlertTriangle size={17} className="mt-0.5 shrink-0 text-[rgb(var(--hue-amber))]" aria-hidden />
            <p>The fair play check noticed something that is worth a question. It is further down.</p>
          </div>
        )}
      </Stage>
      {children}

      {r.priorities.length > 0 && (
        <Section title="What to work on next">
          <div className="grid gap-3 sm:grid-cols-2">
            {r.priorities.map((p, i) => (
              <div key={p.topicId} className="flex flex-col rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]">
                <div className="flex items-start gap-3">
                  <span className="tnum flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-[12px] font-bold text-accent-on">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold text-white">{sentence(p.topic)}</p>
                    <p className="mt-1 text-[13.5px] leading-[1.55] text-calm">{p.action}</p>
                  </div>
                </div>
                {!teacher && (
                  <div className="mt-auto flex gap-2 pt-3.5 pl-9 print:hidden">
                    <LinkButton size="sm" variant="secondary" to={`/practice?topic=${encodeURIComponent(p.topicId)}`}>Practise</LinkButton>
                    <LinkButton size="sm" variant="ghost" to={`/lessons/${encodeURIComponent(p.topicId)}`}>Lesson</LinkButton>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title="Round by round">
        <div className="grid gap-3 sm:grid-cols-2">
          {r.rounds.map((x) => {
            const meta = ROUND_META[x.round];
            return (
              <div key={x.round} className="rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <IconTile art={meta.art} size="sm" />
                    <div>
                      <p className="text-[14.5px] font-semibold text-white">{x.round === 'panel' ? x.title : ROUND[x.round]}</p>
                      <p className="tnum text-[12px] text-calm">{x.answered} of {x.asked} answered</p>
                    </div>
                  </div>
                  <span className="tnum text-[17px] font-bold text-white">{x.answered && x.percent !== null ? `${x.percent}%` : '—'}</span>
                </div>
                <div className="mt-3">
                  {x.answered && x.percent !== null ? <SegmentedBar value={x.percent} max={100} segments={10} tone={meta.tone} label={ROUND[x.round]} /> : <p className="text-[12.5px] text-calm-faint">Not reached</p>}
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      {(r.strengths.length > 0 || r.communication || faced !== null) && (
        <Section title="What went well">
          <div className="grid gap-3 lg:grid-cols-2">
            {r.strengths.length > 0 && (
              <div className="rounded-[14px] border border-[rgb(var(--edge-emerald))] bg-[rgb(var(--tint-emerald))]/35 p-4 shadow-[var(--lift)]">
                <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-[rgb(var(--hue-emerald))]">
                  <CheckCircle2 size={14} aria-hidden />
                  Strengths
                </div>
                <ul className="mt-2.5 space-y-2 text-[14.5px] leading-[1.5] text-white">
                  {r.strengths.map((s) => (
                    <li key={s} className="flex items-start gap-2">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]" aria-hidden />
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {(r.communication || faced !== null) && (
              <div className="space-y-3">
                {r.communication && (
                  <div className="rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]">
                    <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-[rgb(var(--hue-blue))]">
                      <UserRound size={14} aria-hidden />
                      How {teacher ? 'they' : 'you'} spoke
                    </div>
                    <p className="mt-2 text-[14.5px] leading-[1.55] text-white/90">{r.communication}</p>
                  </div>
                )}
                {faced !== null && (
                  <div className="flex items-center gap-4 rounded-[14px] border border-border bg-surface p-4 shadow-[var(--lift)]">
                    <RadialRing value={faced} max={100} size={52} stroke={5} tone={faced >= 80 ? 'emerald' : faced >= 60 ? 'blue' : 'amber'} center={`${faced}%`} label="Eye contact" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-calm">
                        <Eye size={13} aria-hidden />
                        Eye contact
                      </div>
                      <p className="mt-1 text-[13.5px] leading-[1.5] text-white/90">
                        {faced >= 80 ? 'Strong camera contact — a panel notices and likes it.' : faced >= 60 ? 'Look at the interviewer a little more while speaking.' : 'Look at the interviewer while speaking. Panels take it as confidence.'}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </Section>
      )}

      <Across report={r} teacher={teacher} />

      {r.fairPlay && <FairPlay f={r.fairPlay} teacher={teacher} onLooked={onLooked} />}

      <Section
        title={teacher ? 'Answers' : 'Your answers'}
        note={[
          r.answers.some((a) => a.quote) && `Deciding words are highlighted. If a mark looks wrong, ${teacher ? 'change it below the answer' : 'ask your teacher to look at it'}.`,
          !short && r.answers.length < asked && 'Unreached or unanswered questions are left out of the score.',
        ].filter(Boolean).join(' ') || undefined}
      >
        <ul className="space-y-3">
          {r.answers.map((a, i) => (
            <Answer key={a.id} a={a} at={i + 1} open={r.kind === 'retake' || i === 0} soundPath={soundPath} onCorrect={onCorrect} onRestore={onRestore} />
          ))}
        </ul>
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
  const tone = markTone(a);
  return (
    <li className={cn('overflow-hidden rounded-[16px] border bg-surface shadow-[var(--lift)] transition-colors', a.unsafe ? 'border-[rgb(var(--edge-rose))]' : 'border-border')}>
      <details className="group" open={open || a.unsafe || undefined}>
        <summary className="flex cursor-pointer list-none items-start justify-between gap-4 px-4 py-4 outline-none transition-colors hover:bg-primary/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60 sm:px-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="tnum mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-primary text-[12px] font-bold text-calm">
              {String(at).padStart(2, '0')}
            </span>
            <div className="min-w-0">
              <span className="block text-[15.5px] font-semibold leading-[1.4] text-white">{a.question}</span>
              <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12.5px] text-calm">
                <span className="rounded-md bg-primary px-2 py-0.5 font-medium text-white/85">{sentence(a.topic)}</span>
                <span>Asked by {PANEL[a.by].name}</span>
                {a.unsafe && <Pill tone="rose" icon={ShieldAlert}>Unsafe</Pill>}
                {a.corrected && <Pill tone="violet">Teacher edited</Pill>}
              </span>
            </div>
          </div>
          <span className="flex shrink-0 items-center gap-2.5 pt-0.5">
            <Pill tone={tone} className="tnum px-2.5 py-1 text-[12.5px] font-semibold">
              {a.mark === null ? 'Not marked' : <>{a.mark}/4<span className="hidden sm:inline"> · {markWord(a)}</span></>}
            </Pill>
            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-primary text-calm transition-transform group-open:rotate-180 print:hidden" aria-hidden>
              <ChevronDown size={15} />
            </span>
          </span>
        </summary>

        <div className="space-y-4 border-t border-border bg-primary/25 px-4 py-5 sm:px-5">
          {/* 1. Transcript card — distinct recessed quote block */}
          {a.before ? (
            <div className="rounded-[13px] border border-border bg-surface p-4">
              <Before a={a} teacher={Boolean(onCorrect)} />
            </div>
          ) : (
            <div className="rounded-[13px] border border-border bg-surface p-4">
              <div className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-calm-faint">
                <MessageSquareQuote size={14} className="text-calm" aria-hidden />
                {onCorrect ? 'What was said' : 'What you said'}
              </div>
              <Said answer={a.answer} quote={a.quote} className="mt-2.5" />
              {a.sounds.length > 0 && (
                <div className="mt-3.5 flex flex-wrap gap-2 border-t border-border pt-3">
                  {a.sounds.map((x, i) => (
                    <Hear key={x.id} path={soundPath(x.id)} ms={x.ms} cut={x.cut} label={i ? `Hear part ${i + 1}` : onCorrect ? 'Hear this answer' : 'Hear yourself'} />
                  ))}
                </div>
              )}
            </div>
          )}

          {a.before && a.sounds.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {a.sounds.map((x, i) => (
                <Hear key={x.id} path={soundPath(x.id)} ms={x.ms} cut={x.cut} label={i ? `Hear part ${i + 1}` : onCorrect ? 'Hear this answer' : 'Hear yourself'} />
              ))}
            </div>
          )}

          {/* 2. Delivery & composure — distinct horizontal pill timeline */}
          {a.steps.length > 0 && (
            <div className="rounded-[13px] border border-[rgb(var(--edge-violet))] bg-[rgb(var(--tint-violet))]/25 px-4 py-3.5">
              <div className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[rgb(var(--hue-violet))]">
                <Activity size={14} aria-hidden />
                {onCorrect ? 'How it came across' : 'How you came across'}
              </div>
              <div className="mt-2.5">
                <Steps steps={a.steps} by={a.by} />
              </div>
            </div>
          )}

          {/* 3 & 4. Examiner verdict + Better answer side-by-side on wide screens, distinct callout styles */}
          {(a.reason || a.better) && (
            <div className={cn('grid gap-3.5', a.reason && a.better && 'lg:grid-cols-2')}>
              {a.reason && (
                <div
                  className={cn(
                    'rounded-[13px] border border-l-[3px] p-4',
                    TONE[tone].border,
                    TONE[tone].soft,
                    tone === 'rose' ? 'border-l-[#F43F5E]' : tone === 'amber' ? 'border-l-[#F59E0B]' : tone === 'emerald' ? 'border-l-[#10B981]' : 'border-l-[#3B82F6]',
                  )}
                >
                  <div className={cn('flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.08em]', TONE[tone].text)}>
                    {tone === 'rose' || tone === 'amber' ? <AlertTriangle size={14} aria-hidden /> : <ClipboardCheck size={14} aria-hidden />}
                    {a.corrected ? 'Why this mark (teacher)' : 'Why this mark'}
                  </div>
                  <p className="mt-2 text-[14.5px] leading-[1.6] text-white">{a.reason}</p>
                </div>
              )}

              {a.better && (
                <div className="rounded-[13px] border border-[rgb(var(--edge-emerald))] bg-surface p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[rgb(var(--hue-emerald))]">
                      <Sparkles size={14} aria-hidden />
                      A better answer
                    </span>
                    <span className="rounded-full bg-[rgb(var(--tint-emerald))] px-2 py-0.5 text-[11px] font-medium text-[rgb(var(--hue-emerald))]">
                      Model response
                    </span>
                  </div>
                  <p className="mt-2.5 border-l-2 border-[rgb(var(--edge-emerald))] pl-3.5 text-[14.5px] leading-[1.65] text-white/95">
                    {a.better}
                  </p>
                </div>
              )}
            </div>
          )}

          {onCorrect && <Correct a={a} onCorrect={onCorrect} onRestore={onRestore} />}
        </div>
      </details>
    </li>
  );
}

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
    <form onSubmit={save} className="space-y-3 rounded-[13px] border border-border-strong bg-surface p-4 print:hidden">
      <Select label="Mark" value={mark} onChange={(e) => setMark(e.target.value)}>{MARK_LABELS.map((l, i) => <option key={l} value={i}>{i}: {l}</option>)}</Select>
      <Input label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} required minLength={4} maxLength={600} hint="The student reads this." autoFocus />
      <label className="flex items-center gap-2.5 text-[14px]"><input type="checkbox" className="h-4 w-4 accent-accent" checked={unsafe} onChange={(e) => setUnsafe(e.target.checked)} />The answer describes something unsafe</label>
      <Wrong>{go.problem}</Wrong>
      <div className="flex gap-2"><Button type="submit" size="sm" loading={go.busy}>Save the mark</Button><Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
    </form>
  );
}
