/** A finished written test: the marks, where they were lost, and every question with its solution. For the student and the teacher. */
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Check, Minus, X } from 'lucide-react';
import type { CetAttempt, CetQuestion } from '../../shared/views';
import { SUBJECT_NAME } from '../../shared/cet/papers';
import { cetTopic } from '../../shared/cet/topics';
import { cn } from '../lib/cn';
import { Quiet, Section, Stage, plural, tableHead } from './parts';

export const LETTER = ['A', 'B', 'C', 'D'];
const how = (q: CetQuestion): 'right' | 'wrong' | 'blank' => (q.given === null ? 'blank' : q.given === q.right ? 'right' : 'wrong');
const marks = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 2 }).replace('-', '−');

export function TestResult({ attempt: a, own = true }: { attempt: CetAttempt; own?: boolean }) {
  const r = a.result;
  if (!r) return <Quiet className="mt-6">There is no result for this test.</Quiet>;
  const minutes = Math.max(1, Math.round((Date.parse(a.finishedAt!) - Date.parse(a.startedAt)) / 60_000));
  const guessed = r.wrong > 0 && a.wrong > 0;
  const worst = r.topics.filter((t) => t.wrong + t.blank > 0).sort((x, y) => (y.wrong + y.blank) / y.total - (x.wrong + x.blank) / x.total || y.wrong - x.wrong).slice(0, 5);
  return (
    <>
      <Stage className="mt-6">
        <p className="tnum font-montserrat text-[34px] font-bold leading-none tracking-[-0.02em] sm:text-[40px]">{marks(r.marks)}<span className="text-[20px] font-semibold text-calm"> of {r.total} marks</span></p>
        <p className="mt-3 max-w-[60ch] text-[15px] leading-[1.55] text-calm">
          {plural(r.right, 'right answer')}, {r.wrong} wrong, {r.blank} left blank{a.kind === 'practice' ? '' : `, in ${plural(minutes, 'minute')}`}.
          {guessed && ` Wrong answers took ${marks(r.lost)} marks off.${r.wrong > r.right / 2 ? ' Leave out what you cannot narrow down to two.' : ''}`}
        </p>
        {a.kind === 'paper' && <p className="mt-3 max-w-[60ch] text-[13px] leading-[1.5] text-calm-faint">This is a practice paper. It does not say what rank or marks {own ? 'you' : 'they'} would get in the real test.</p>}
      </Stage>

      {r.subjects.length > 1 && (
        <Section title="Subject by subject">
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead><tr className={tableHead}><th className="py-2 pr-2 sm:pr-4 font-normal">Subject</th><th className="py-2 pr-2 sm:pr-4 text-right font-normal">Right</th><th className="py-2 pr-2 sm:pr-4 text-right font-normal">Wrong</th><th className="py-2 pr-2 sm:pr-4 text-right font-normal">Blank</th><th className="py-2 text-right font-normal">Marks</th></tr></thead>
              <tbody>
                {r.subjects.map((s) => (
                  <tr key={s.subject} className="tnum border-b border-white/5">
                    <th scope="row" className="py-2.5 pr-2 sm:pr-4 text-left text-[15px] font-medium">{SUBJECT_NAME[s.subject]}</th>
                    <td className="py-2.5 pr-2 sm:pr-4 text-right">{s.right}</td><td className="py-2.5 pr-2 sm:pr-4 text-right">{s.wrong}</td><td className="py-2.5 pr-2 sm:pr-4 text-right">{s.blank}</td>
                    <td className="py-2.5 text-right font-semibold">{marks(s.marks)} <span className="font-normal text-calm">of {s.total}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {a.kind !== 'practice' && worst.length > 0 && (
        <Section title={own ? 'Where to work next' : 'Where most marks were lost'}>
          <ul className="divide-y divide-white/10 border-y border-white/10">
            {worst.map((t) => {
              const name = cetTopic(t.topicId)?.name ?? t.topicId;
              return (
                <li key={t.topicId} className="flex items-center justify-between gap-4 py-3 text-[15px]">
                  <span className="min-w-0">{own ? <Link to={`/test/topics/${t.topicId}`} className="font-medium underline-offset-4 hover:underline">{name}</Link> : name}</span>
                  <span className="tnum shrink-0 text-[14px] text-calm">{t.right} of {t.total} right</span>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      <Review questions={a.questions} own={own} />
    </>
  );
}

const SHOW = { wrong: 'Wrong', blank: 'Blank', right: 'Right', all: 'All' } as const;

function Review({ questions, own }: { questions: CetQuestion[]; own: boolean }) {
  const count = useMemo(() => ({ wrong: 0, blank: 0, right: 0, all: questions.length, ...questions.reduce<Record<string, number>>((n, q) => ({ ...n, [how(q)]: (n[how(q)] ?? 0) + 1 }), {}) }), [questions]);
  const [show, setShow] = useState<keyof typeof SHOW>(count.wrong ? 'wrong' : count.blank ? 'blank' : 'all');
  const list = questions.filter((q) => show === 'all' || how(q) === show);
  return (
    <Section title="Question by question">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Which questions to show">
        {(Object.keys(SHOW) as Array<keyof typeof SHOW>).map((k) => (
          <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)} className={cn('tnum rounded-lg border px-3 py-1.5 text-[14px] font-medium', show === k ? 'border-white/60 bg-white/10 text-white' : 'border-border text-calm hover:text-white')}>{SHOW[k]} <span className="font-normal text-calm">{count[k]}</span></button>
        ))}
      </div>
      {list.length ? (
        <ol className="mt-4 divide-y divide-white/10 border-y border-white/10">
          {list.map((q) => (
            <li key={q.n} className="py-5">
              <p className="text-[13px] text-calm">Question {q.n + 1}, {q.topic || 'removed'}</p>
              <p className="mt-1 max-w-[68ch] whitespace-pre-line text-[15px] font-medium leading-[1.55]">{q.text}</p>
              <Options question={q} own={own} />
              <Why question={q} />
            </li>
          ))}
        </ol>
      ) : <Quiet className="mt-4">There are none of these.</Quiet>}
    </Section>
  );
}

/** The four answers once the right one is known. */
export function Options({ question: q, own = true }: { question: CetQuestion; own?: boolean }) {
  return (
    <ul className="mt-3 grid gap-1.5">
      {q.options.map((o, i) => {
        const right = i === q.right;
        const given = i === q.given;
        return (
          <li key={i} className={cn('flex max-w-[68ch] items-start gap-3 rounded-lg px-3 py-2 text-[15px] leading-[1.5]', right ? 'bg-white/[0.07]' : 'text-calm')}>
            <span className="w-4 shrink-0 text-calm">{LETTER[i]}</span>
            <span className="min-w-0 flex-1 break-words">{o}</span>
            {(right || given) && (
              <span className={cn('flex shrink-0 items-center gap-1 text-[13px] font-medium', right ? 'text-success' : 'text-danger')}>
                {right ? <Check size={14} aria-hidden /> : <X size={14} aria-hidden />}{right ? (given ? (own ? 'Your answer, right' : 'Their answer, right') : 'Right answer') : own ? 'Your answer' : 'Their answer'}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export const Why = ({ question: q }: { question: CetQuestion }) => (
  <div className="mt-3 max-w-[68ch] space-y-1 text-[14px] leading-[1.55] text-calm">
    {q.given === null && <p className="flex items-center gap-1.5"><Minus size={14} aria-hidden />Left blank</p>}
    {q.solution && <p>{q.solution}</p>}
    {q.corrected && <p className="text-warning">This question was corrected after the test. The marks above are as they were given then.</p>}
  </div>
);
