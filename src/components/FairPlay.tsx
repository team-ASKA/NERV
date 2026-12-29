/** What the fair play check noticed in an interview. The student and the teacher read the same list. */
import { ROUNDS } from '../../shared/rounds';
import type { FairPlayView } from '../../shared/views';
import { NOTICE_LABEL, totals, type NoticeTotal } from '../../shared/watch';
import { useAction } from '../api/useApi';
import { cn } from '../lib/cn';
import { Quiet, ROUND, Rows, Section, Wrong } from './parts';
import { Button } from './ui';

const lasting = (s: number) => (s < 90 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`);
const listed = (v: number[]) => (v.length < 2 ? `${v[0]}` : `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}`);

/** "Fundamentals, questions 2 and 5. Ship and safety, question 1." */
const places = (t: NoticeTotal) =>
  ROUNDS.flatMap((round) => {
    const at = t.places.filter((p) => p.round === round).map((p) => p.question).sort((a, b) => a - b);
    return at.length ? [`${ROUND[round]}, ${at.length === 1 ? 'question' : 'questions'} ${listed(at)}`] : [];
  }).join('. ');

const part = (ms: number, of: number) => Math.min(100, Math.round((ms / of) * 100));

/** In whole percent, or null when a minute was not reached: how much of the time their face was in the picture, and for
 *  how much of that they faced the screen. In the dark nobody can know, so it does not count against them. */
export function onCamera(f: FairPlayView | null): { seen: number | null; faced: number | null } {
  const c = f?.camera;
  return { seen: c && c.watched >= 60_000 ? part(c.seen, c.watched) : null, faced: c && c.seen >= 60_000 ? part(c.faced, c.seen) : null };
}

export function FairPlay({ f, teacher, onLooked }: { f: FairPlayView; teacher: boolean; onLooked?: () => Promise<unknown> }) {
  const go = useAction();
  const rows = totals(f.notices);
  const { seen } = onCamera(f);
  const camera = f.camera?.camera;
  const [their, They] = teacher ? ['their', 'Their'] : ['your', 'Your'];
  return (
    <Section title="Fair play" note={`Noticed on ${their} device while the interview ran. No mark changes because of it.`}>
      {rows.length > 0 ? (
        <Rows>
          {rows.map((t) => (
            <li key={t.kind} className="flex items-baseline justify-between gap-4 py-3">
              <span className="min-w-0">
                <span className="block text-[15px]">{NOTICE_LABEL[t.kind]}</span>
                {t.places.length > 0 && <span className="block text-[13px] text-calm">{places(t)}</span>}
              </span>
              <span className={cn('tnum shrink-0 text-right text-[14px]', teacher && f.look.includes(t.kind) ? 'font-semibold text-warning' : 'text-calm')}>
                {t.times === 1 ? 'Once' : `${t.times} times`}{t.seconds > 0 && `, ${lasting(t.seconds)}`}
              </span>
            </li>
          ))}
        </Rows>
      ) : <Quiet>Nothing was noticed.</Quiet>}
      {seen !== null && <p className="mt-3 max-w-[64ch] text-[14px] leading-[1.55] text-calm">{They} face was in the picture for {seen}% of the time.</p>}
      {camera === 'off' && <p className="mt-3 max-w-[64ch] text-[14px] leading-[1.55] text-calm">{They} camera was off, so only the page was checked.</p>}
      {camera === 'failed' && <p className="mt-3 max-w-[64ch] text-[14px] leading-[1.55] text-calm">The camera check could not run on {their} device, so only the page was checked.</p>}
      {teacher && f.state !== 'clear' && (
        <div className="mt-4 print:hidden">
          <p className="max-w-[64ch] text-[14px] leading-[1.55] text-white/90">{f.state === 'seen' ? 'A teacher has looked at this.' : 'There may be a simple reason. Ask before you decide anything: a brother walked in, the phone rang, the light went out.'}</p>
          {f.state === 'look' && onLooked && <Button className="mt-3" size="sm" variant="secondary" loading={go.busy} onClick={() => void go.run(onLooked)}>I have looked at this</Button>}
          <Wrong className="mt-2">{go.problem}</Wrong>
        </div>
      )}
    </Section>
  );
}
