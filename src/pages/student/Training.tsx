/** The training ground: what NERV has learned about you, as a map, and the shortest way to get better. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { Idea, KnowledgeView } from '../../../shared/views';
import { AREAS } from '../../../shared/rounds';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { IDEA, LinkButton, PageTitle, ROUND, Rows, STANDING, Section, Stage, Stale, Wrong, ago, pending, plural, sentence } from '../../components/parts';
import { Button, useConfirm } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useSession } from '../../session/SessionContext';
import { KnowledgeMap, MapKey } from './KnowledgeMap';
import { useStart } from './useStart';

const NARROW = '(max-width: 639px)';
function useNarrow(): boolean {
  const [on, setOn] = useState(() => matchMedia(NARROW).matches);
  useEffect(() => {
    const m = matchMedia(NARROW);
    const tell = () => setOn(m.matches);
    m.addEventListener('change', tell);
    return () => m.removeEventListener('change', tell);
  }, []);
  return on;
}

export default function Training() {
  const map = useApi<KnowledgeView>('/learn/map');
  const d = map.data;
  const { reload } = map;
  // It takes the agent some seconds. Look again until it is done, and not for ever.
  const looked = useRef(0);
  useEffect(() => {
    if (!d?.thinking || looked.current > 30) return;
    const t = setTimeout(() => {
      looked.current += 1;
      void reload();
    }, 4_000);
    return () => clearTimeout(t);
  }, [d, reload]);
  return (
    <Shell width="wide" title="Training ground">
      <PageTitle note="NERV reads every answer you give and keeps a map of what you know. Your interviews and your practice go by it.">Training ground</PageTitle>
      {pending(map) ?? <Content d={d!} change={(f) => map.set(f)} />}
      <Stale problem={d ? map.problem : null} />
    </Shell>
  );
}

function Content({ d, change }: { d: KnowledgeView; change: (f: (d: KnowledgeView) => KnowledgeView) => void }) {
  const { me } = useSession();
  const narrow = useNarrow();
  const [picked, setPicked] = useState<string | null>(null);
  const focus = useMemo(() => new Set(d.mind?.focus.map((f) => f.topicId)), [d.mind]);
  const chosen = picked ?? d.mind?.focus[0]?.topicId ?? d.ideas[0]?.topicId ?? d.topics.find((t) => t.standing === 'weak')?.id ?? d.topics.find((t) => t.thisWeek)?.id ?? d.topics[0]?.id ?? null;
  const panel = useRef<HTMLDivElement>(null);
  const choose = (id: string) => {
    setPicked(id);
    if (narrow) panel.current?.scrollIntoView({ block: 'nearest' });
  };
  const better = d.ideas.filter((i) => i.state === 'solid' && i.first !== 'solid');
  const initials = (me?.name ?? 'You').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <>
      <Stage className="mt-6">
        <h2 className="text-[14px] text-calm">From your coach{d.mind && `, ${ago(d.mind.at).toLowerCase()}`}</h2>
        <p className="mt-2 max-w-[62ch] font-montserrat text-[19px] font-bold leading-[1.4] tracking-[-0.01em] sm:text-[21px]">
          {d.mind?.message ?? (d.topics.some((t) => t.attempts > 0) ? 'Your map shows where you stand. Answer a few more questions, and I can tell you exactly which ideas to work on.' : 'Answer a few questions, and this map begins to fill. Every answer tells me what you know and what to ask next.')}
        </p>
        <p role="status" className={cn('text-[14px] text-calm', d.thinking && 'mt-3')}>{d.thinking ? 'Reading your latest answers. This takes a few seconds.' : ''}</p>
        {d.mind && d.mind.focus.length > 0 && (
          <ol className="mt-5 divide-y divide-white/10 border-y border-white/10">
            {d.mind.focus.map((f, i) => (
              <li key={f.topicId} className="flex items-center gap-4 py-3.5">
                <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium">{sentence(f.topic)}</span><span className="block max-w-[62ch] text-[14px] leading-[1.5] text-calm">{f.why}</span></span>
                <LinkButton className="shrink-0" variant={i === 0 ? 'primary' : 'secondary'} to={`/practice?topic=${encodeURIComponent(f.topicId)}`} aria-label={`Practise: ${f.topic}`}>Practise</LinkButton>
              </li>
            ))}
          </ol>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          <LinkButton size="lg" variant={d.mind?.focus.length ? 'secondary' : 'primary'} to="/practice" rightIcon={<ArrowRight size={16} aria-hidden />}>{d.topics.some((t) => t.attempts > 0) ? 'Practise what I need most' : 'Answer the first one'}</LinkButton>
          {d.topics.some((t) => t.attempts > 0) && <LinkButton size="lg" variant="ghost" to="/practice?mode=mistakes">Go over my mistakes</LinkButton>}
        </div>
      </Stage>

      <section className="mt-10">
        <h2 className="text-[17px] font-semibold">Your map</h2>
        <p className="mt-1 max-w-[62ch] text-[14px] leading-[1.5] text-calm">Choose a topic to see the ideas NERV found in your answers. Lines join topics that build on each other.</p>
        <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:items-start">
          <div className="rounded-[14px] border border-white/10 bg-[#101013] p-3 sm:p-4">
            <KnowledgeMap data={d} chosen={chosen} focus={focus} compact={narrow} initials={initials} onChoose={choose} />
            <div className="mt-2 border-t border-white/10 pt-3"><MapKey /></div>
          </div>
          <div ref={panel} className="scroll-mt-20 lg:sticky lg:top-20" aria-live="polite">{chosen && <TopicPanel key={chosen} d={d} id={chosen} onChoose={choose} change={change} />}</div>
        </div>
      </section>

      {(better.length > 0 || (d.mind?.habits.length ?? 0) > 0) && (
        <div className="grid gap-x-10 sm:grid-cols-2">
          {better.length > 0 && (
            <Section title="What got better">
              <Rows>{better.slice(0, 5).map((i) => <li key={i.id} className="py-3 text-[14px] leading-[1.5]"><span className="block text-[15px] font-medium">{sentence(i.name)}</span><span className="text-calm">{IDEA[i.first].label} when you first spoke about it, <span className="text-success">solid</span> now</span></li>)}</Rows>
            </Section>
          )}
          {d.mind && d.mind.habits.length > 0 && (
            <Section title="How you answer">
              <Rows>{d.mind.habits.map((h) => <li key={h.text} className="flex justify-between gap-4 py-3 text-[15px] leading-[1.5]"><span>{sentence(h.text)}</span><span className={cn('shrink-0 text-[14px]', h.good ? 'text-success' : 'text-warning')}>{h.good ? 'Keep it' : 'Change it'}</span></li>)}</Rows>
            </Section>
          )}
        </div>
      )}

      <Section title="All topics">
        {AREAS.map((a) => {
          const own = d.topics.filter((t) => t.round === a);
          return own.length > 0 && (
            <details key={a} className="border-t border-white/10 last:border-b">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3.5 text-[15px] font-medium">{ROUND[a]}<span className="tnum text-[14px] font-normal text-calm">{own.filter((t) => t.standing === 'strong').length} of {own.length} strong</span></summary>
              <ul className="pb-3">
                {own.map((t) => {
                  const n = d.ideas.filter((i) => i.topicId === t.id).length;
                  return (
                    <li key={t.id}>
                      <button type="button" onClick={() => { setPicked(t.id); panel.current?.scrollIntoView({ block: 'center' }); }} className="flex w-full items-center justify-between gap-4 rounded-lg px-2 py-2.5 text-left text-[14px] hover:bg-white/5">
                        <span>{sentence(t.name)}{n > 0 && <span className="text-calm">, {plural(n, 'idea')}</span>}</span><span className={cn('shrink-0', STANDING[t.standing].className)}>{STANDING[t.standing].label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </details>
          );
        })}
      </Section>
      <p className="mt-6 max-w-[64ch] text-[13px] leading-[1.55] text-calm">An AI makes this map from your own words, so it can be wrong. It never changes a mark. Your teachers can see it too.{d.mind && ` It has read ${plural(d.mind.answers, 'answer')}.`}</p>
    </>
  );
}

function TopicPanel({ d, id, onChoose, change }: { d: KnowledgeView; id: string; onChoose: (id: string) => void; change: (f: (d: KnowledgeView) => KnowledgeView) => void }) {
  const t = d.topics.find((x) => x.id === id);
  const drill = useStart();
  const ask = useConfirm();
  const drop = useAction();
  if (!t) return null;
  const ideas = d.ideas.filter((i) => i.topicId === id);
  const name = (x: string) => sentence(d.topics.find((y) => y.id === x)?.name ?? '');
  const under = d.links.filter(([, b]) => b === id).map(([a]) => a);
  const over = d.links.filter(([a]) => a === id).map(([, b]) => b);
  const remove = async (i: Idea) => {
    if (!(await ask({ title: 'Take this off your map?', body: `“${sentence(i.name)}” is not used any more, and does not come back.`, action: 'Take it off' }))) return;
    void drop.run(async () => {
      await api.delete(`/learn/ideas/${i.id}`);
      change((x) => ({ ...x, ideas: x.ideas.filter((y) => y.id !== i.id) }));
    });
  };
  const links = (title: string, list: string[]) => list.length > 0 && (
    <p className="mt-2 text-[14px] leading-[1.7] text-calm">{title}: {list.map((x, n) => <span key={x}>{n > 0 && ', '}<button type="button" onClick={() => onChoose(x)} className="rounded text-white underline underline-offset-4">{name(x)}</button></span>)}</p>
  );
  return (
    <div className="rounded-[14px] border border-white/10 bg-[#101013] p-5">
      <h3 className="font-montserrat text-[19px] font-bold leading-[1.25] tracking-[-0.01em]">{sentence(t.name)}</h3>
      <p className="mt-1 text-[14px] text-calm"><span className={STANDING[t.standing].className}>{STANDING[t.standing].label}</span>{t.attempts > 0 && `, ${plural(t.attempts, 'answer')}`}{t.safety && ', about safety'}{t.read && ', lesson read'}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <LinkButton size="sm" to={`/practice?topic=${encodeURIComponent(id)}`}>Practise</LinkButton>
        <LinkButton size="sm" variant="secondary" to={`/lessons/${encodeURIComponent(id)}`}>Lesson</LinkButton>
        <Button size="sm" variant="secondary" loading={drill.busy} onClick={() => drill.start({ kind: 'drill', focusTopic: id })}>Drill, aloud</Button>
      </div>
      <Wrong className="mt-3">{drill.problem ?? drop.problem}</Wrong>
      {ideas.length ? (
        <ul className="mt-5 divide-y divide-white/10 border-t border-white/10">
          {ideas.map((i) => (
            <li key={i.id} className="py-3.5">
              <p className="flex items-baseline justify-between gap-3"><span className="text-[15px] font-medium leading-[1.4]">{sentence(i.name)}</span><span className={cn('shrink-0 text-[13px] font-medium', IDEA[i.state].className)}>{IDEA[i.state].label}</span></p>
              <p className="mt-1 text-[14px] leading-[1.5] text-calm">{i.note}</p>
              {i.quote && <p className="mt-1.5 border-l-2 border-white/20 pl-3 text-[14px] leading-[1.5] text-calm">You said: “{i.quote}”</p>}
              <p className="mt-1.5 flex flex-wrap gap-x-3 text-[13px] text-calm">
                {i.also && <span>Also matters for <button type="button" onClick={() => onChoose(i.also!)} className="rounded text-white underline underline-offset-4">{name(i.also).toLowerCase()}</button></span>}
                <button type="button" onClick={() => void remove(i)} disabled={drop.busy} aria-label={`Not right: ${i.name}`} className="rounded underline underline-offset-4 hover:text-white">Not right?</button>
              </p>
            </li>
          ))}
        </ul>
      ) : <p className="mt-5 border-t border-white/10 pt-4 text-[14px] leading-[1.55] text-calm">{t.attempts ? 'No single ideas noted here yet. They appear after your next answers on this.' : 'You have not spoken about this yet.'}</p>}
      {(under.length > 0 || over.length > 0) && <div className={cn('border-t border-white/10 pt-2', !ideas.length && 'mt-4')}>{links('Builds on', under)}{links('Helps with', over)}</div>}
    </div>
  );
}
