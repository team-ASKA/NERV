/** How somebody came across in an interview, beside their marks. The student and the teacher read the same. */
import type { ReactNode } from 'react';
import type { Finding, Step } from '../../shared/across';
import { SIGNS } from '../../shared/mood';
import { PANEL, type Panelist } from '../../shared/panel';
import type { Purpose } from '../../shared/plannedTurn';
import type { ReportView } from '../../shared/views';
import { cn } from '../lib/cn';
import { MOOD_WORD } from '../mood/words';
import { LineChart } from './charts';
import { Section, lower } from './parts';

const listed = (v: readonly string[]) => (v.length < 2 ? v.join('') : `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}`);
/** "questions 2 and 5", as they are numbered in the list of answers. */
const questions = (at: readonly number[]) => `${at.length === 1 ? 'question' : 'questions'} ${listed(at.map((i) => String(i + 1)))}`;
const STAYED: Record<Purpose, string> = { probe: 'asked once more', hint: 'gave a hint', deeper: 'went deeper', return: 'came back to it later' };

function said(f: Finding, r: ReportView, teacher: boolean): { title: string; text: ReactNode } {
  if (f.type === 'bold') {
    return {
      title: `Sure, and not right: ${questions(f.answers)}`,
      text: teacher ? 'They did not notice it themselves, so go through it together first. On a ship a confident mistake is the dangerous one.' : 'You did not notice it yourself, so learn these first. On a ship a confident mistake is the dangerous one.',
    };
  }
  if (f.type === 'doubted') {
    return { title: `Right, but it did not sound like it: ${questions(f.answers)}`, text: teacher ? 'They knew this. Have them say the answer first and the reason after it, without "I think" and "maybe".' : 'You knew this. Say the answer first and the reason after it, and leave out "I think" and "maybe".' };
  }
  if (f.type === 'keen') {
    const topics = [...new Set(f.answers.map((i) => lower(r.answers[i]!.topic)))].slice(0, 3);
    return { title: `Most alive on ${listed(topics)}`, text: `When a panel leaves the choice open, as in "Tell us about yourself", this is the subject to bring up. Interest is hard to pretend, and panels like it.` };
  }
  return { title: `Nervous at first, calm from question ${f.from + 1} on`, text: teacher ? 'They settled by themselves. Their calm comes with speaking, so an easy first question helps them.' : 'You settled by yourself. On the day, take the first minute slowly: your calm comes with speaking.' };
}

const word = (v: number) => (v >= 80 ? 'Much more than usual' : v >= 60 ? 'More than usual' : v > 40 ? 'As usual' : v > 20 ? 'Less than usual' : 'Much less than usual');

export function Across({ report: r, teacher }: { report: ReportView; teacher: boolean }) {
  if (!r.across) return null;
  const read = r.answers.flatMap((a, i) => (a.steps[0] ? [{ a, i, step: a.steps[0] }] : []));
  return (
    <Section title={teacher ? 'How they came across' : 'How you came across'} note={`An estimate from ${teacher ? 'their' : 'your'} voice, words and pauses, and ${teacher ? 'their' : 'your'} face if the camera was on, compared with how ${teacher ? 'they usually are' : 'you usually are'}. It can be wrong, and it changes no mark.`}>
      {r.across.findings.length > 0 ? (
        <ul className="divide-y divide-white/10 border-y border-white/10">
          {r.across.findings.map((f) => {
            const { title, text } = said(f, r, teacher);
            return <li key={f.type} className="py-3.5"><p className="text-[15px] font-semibold">{title}</p><p className="mt-1 max-w-[62ch] text-[14px] leading-[1.55] text-calm">{text}</p></li>;
          })}
        </ul>
      ) : <p className="text-[15px] text-calm">Much as usual, from beginning to end.</p>}
      {read.length >= 4 && (
        <div className="mt-7">
          <h3 className="text-[15px] font-semibold">Sureness, question by question</h3>
          <LineChart
            className="mt-2"
            name="Sureness"
            first="Question"
            max={100}
            height={170}
            format={word}
            scale={{ 0: 'Less', 50: 'Usual', 100: 'More' }}
            points={read.map(({ a, i, step }) => ({ key: a.id, label: `Question ${i + 1}`, short: String(i + 1), value: Math.round(50 + step.sureness * 50), note: `${lower(MOOD_WORD[step.kind])}${a.mark === null ? '' : `, ${a.mark} of 4`}` }))}
          />
        </div>
      )}
    </Section>
  );
}

const STEP_TONE: Record<Step['kind'], { dot: string; pill: string }> = {
  sure: { dot: 'bg-[#10B981]', pill: 'border-[rgb(var(--edge-emerald))] bg-[rgb(var(--tint-emerald))]/60 text-[rgb(var(--hue-emerald))]' },
  even: { dot: 'bg-[#3B82F6]', pill: 'border-[rgb(var(--edge-blue))] bg-[rgb(var(--tint-blue))]/60 text-[rgb(var(--hue-blue))]' },
  keen: { dot: 'bg-[#8B5CF6]', pill: 'border-[rgb(var(--edge-violet))] bg-[rgb(var(--tint-violet))]/60 text-[rgb(var(--hue-violet))]' },
  unsure: { dot: 'bg-[#F59E0B]', pill: 'border-[rgb(var(--edge-amber))] bg-[rgb(var(--tint-amber))]/60 text-[rgb(var(--hue-amber))]' },
  tense: { dot: 'bg-[#F43F5E]', pill: 'border-[rgb(var(--edge-rose))] bg-[rgb(var(--tint-rose))]/60 text-[rgb(var(--hue-rose))]' },
  flat: { dot: 'bg-[#64748B]', pill: 'border-[rgb(var(--edge-slate))] bg-[rgb(var(--tint-slate))]/60 text-[rgb(var(--hue-slate))]' },
};

/** Visual step chips: "Unsure (more pauses) → Aria gave a hint → Then sure" */
export function Steps({ steps, by }: { steps: readonly Step[]; by: Panelist }) {
  return (
    <ol className="flex flex-wrap items-center gap-2">
      {steps.map((s, i) => {
        const style = STEP_TONE[s.kind];
        return (
          <li key={i} className="inline-flex flex-wrap items-center gap-2">
            {i > 0 && <span className="text-[12px] font-semibold text-calm-faint" aria-hidden>→</span>}
            <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px] font-semibold', style.pill)}>
              <span className={cn('h-1.5 w-1.5 rounded-full', style.dot)} aria-hidden />
              {i ? `Then ${lower(MOOD_WORD[s.kind])}` : MOOD_WORD[s.kind]}
              {s.why.length > 0 && <span className="font-normal opacity-85">· {s.why.map((w) => SIGNS[w]).join(', ')}</span>}
            </span>
            {s.then && (
              <span className="inline-flex items-center rounded-full border border-border bg-surface px-2.5 py-1 text-[12px] font-medium text-calm">
                {PANEL[by].name} {STAYED[s.then]}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
