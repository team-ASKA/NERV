/**
 * The training ground: a chart of what NERV has learned about you, with a coach
 * beside it. The panel says what to do next, shows a topic, or is the coach.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, GraduationCap, HelpCircle, Mic, PenLine } from 'lucide-react';
import type { CoachView, Idea, KnowledgeView } from '../../../shared/views';
import { AREAS } from '../../../shared/rounds';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { IDEA, LinkButton, PageTitle, ROUND, Rows, STANDING, Section, Stale, Wrong, ago, pending, plural, sentence, textLink } from '../../components/parts';
import { Button, Select, useConfirm } from '../../components/ui';
import { cn } from '../../lib/cn';
import { Coach, type CoachAsk } from './Coach';
import { KnowledgeMap, MapKey } from './KnowledgeMap';
import { useStart } from './useStart';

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
    <Shell width="broad" title="Training ground">
      <PageTitle note="Every answer you give, NERV reads. This is what it knows about you, and a coach to close the gaps with.">Training ground</PageTitle>
      {pending(map) ?? <Content d={d!} change={map.set} reload={reload} again={() => (looked.current = 0)} />}
      <Stale problem={d ? map.problem : null} />
    </Shell>
  );
}

/** The idea of a topic that needs work most. They come weakest first. */
const weakest = (d: KnowledgeView, topicId: string) => d.ideas.filter((i) => i.topicId === topicId && i.state !== 'solid').sort((a, b) => a.strength - b.strength)[0];

interface Next {
  idea: string;
  topic: string;
  why: string;
  go: CoachAsk;
}
/** What to do with the coach, best first: what the agent chose, then the weakest ideas anywhere. */
function route(d: KnowledgeView): Next[] {
  const out: Next[] = (d.mind?.focus ?? []).map((f) => {
    const i = weakest(d, f.topicId);
    return { idea: i?.name ?? f.topic, topic: f.topic, why: f.why, go: { topicId: f.topicId, ideaId: i?.id, mode: 'teach' } };
  });
  for (const i of [...d.ideas].sort((a, b) => a.strength - b.strength)) {
    if (out.length >= 3) break;
    if (i.state === 'solid' || out.some((n) => n.go.topicId === i.topicId)) continue;
    out.push({ idea: i.name, topic: d.topics.find((t) => t.id === i.topicId)?.name ?? '', why: i.note, go: { topicId: i.topicId, ideaId: i.id, mode: 'teach' } });
  }
  return out;
}

function Content({ d, change, reload, again }: { d: KnowledgeView; change: (f: (d: KnowledgeView) => KnowledgeView) => void; reload: () => Promise<void>; again: () => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [asked, setAsked] = useState<CoachAsk | null>(null);
  const [about, setAbout] = useState<CoachView | null>(null);
  const [joined, setJoined] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const steps = useMemo(() => route(d), [d]);
  const begun = d.topics.some((t) => t.attempts > 0);

  const toPanel = () => {
    // On a phone the panel lies under the map.
    if (matchMedia('(max-width: 1023px)').matches) setTimeout(() => panel.current?.scrollIntoView({ block: 'nearest' }), 60);
  };
  const choose = useCallback((id: string | null) => {
    setAsked(null);
    setAbout(null);
    setJoined(false);
    setPicked(id);
  }, []);
  const coach = (a: CoachAsk) => {
    setJoined(false);
    setAbout(null);
    setPicked(a.topicId);
    setAsked(a);
    toPanel();
  };
  const close = () => {
    setAsked(null);
    if (!about) return;
    setAbout(null);
    again();
    void reload();
  };
  // The light on the map changes at once, before the map is asked for again.
  const heard = useCallback((v: CoachView) => {
    setAbout(v);
    if (!v.ideaId || v.state === null) return;
    const { ideaId, state, strength } = v;
    change((x) => ({
      ...x,
      ideas: x.ideas.some((i) => i.id === ideaId)
        ? x.ideas.map((i) => (i.id === ideaId ? { ...i, state, strength: strength!, keep: v.keep || i.keep } : i))
        : [...x.ideas, { id: ideaId, topicId: v.topicId, name: v.idea, state, first: 'gap', note: '', quote: '', keep: v.keep, strength: strength!, also: null, times: 1, at: v.at }],
    }));
  }, [change]);

  const better = d.ideas.filter((i) => i.state === 'solid' && i.first !== 'solid');
  const kept = d.ideas.filter((i) => i.keep);
  const after = asked && steps.find((n) => n.go.topicId !== asked.topicId);
  const { pattern } = d.mind ?? { pattern: null };
  return (
    <>
      <div className="mt-5 overflow-hidden rounded-[18px] border border-white/15 shadow-[var(--lift)] lg:grid lg:h-[calc(100dvh-226px)] lg:max-h-[800px] lg:min-h-[560px] lg:grid-cols-[minmax(0,1fr)_410px]">
        <div className="relative">
          <KnowledgeMap data={d} chosen={picked} idea={about?.ideaId ?? asked?.ideaId} joined={joined && pattern ? pattern.ideas : NONE} onChoose={(id) => { choose(id); toPanel(); }} className={cn('w-full transition-[height] duration-300 lg:!h-full', asked ? 'h-[230px]' : 'h-[min(64dvh,560px)]')} />
          <div className="absolute left-3 top-3 w-[190px]">
            <Select aria-label="Go to a topic" value={picked ?? ''} onChange={(e) => { choose(e.target.value || null); if (e.target.value) toPanel(); }} className="!bg-surface">
              <option value="">Whole map</option>
              {AREAS.map((a) => <optgroup key={a} label={ROUND[a]}>{d.topics.filter((t) => t.round === a).map((t) => <option key={t.id} value={t.id}>{sentence(t.name)}</option>)}</optgroup>)}
            </Select>
          </div>
        </div>
        <div ref={panel} className="flex min-h-0 scroll-mt-16 flex-col border-white/10 bg-surface max-lg:border-t lg:border-l">
          {asked ? (
            <Coach key={`${asked.topicId}${asked.ideaId}${asked.mode}${asked.resume}`} ask={asked} name={d.ideas.find((i) => i.id === asked.ideaId)?.name ?? d.topics.find((t) => t.id === asked.topicId)?.name ?? ''} next={after ?? null} onView={heard} onClose={close} onNext={(a) => { again(); void reload(); coach(a); }} />
          ) : picked ? (
            <div className="overflow-y-auto p-5"><TopicPanel key={picked} d={d} id={picked} onChoose={choose} change={change} onCoach={coach} /></div>
          ) : (
            <Plan d={d} steps={steps} begun={begun} joined={joined} onJoin={() => setJoined((j) => !j)} onCoach={coach} />
          )}
        </div>
      </div>
      <div className="mt-3"><MapKey /></div>

      <div className="grid gap-x-10 lg:grid-cols-2">
        {kept.length > 0 && (
          <Section title="Worth remembering" note="From your talks with the coach. Say it to yourself first, then open it.">
            <ul className="border-t border-white/10">{kept.slice(0, 8).map((i) => (
              <li key={i.id} className="border-b border-white/10"><details><summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3 text-[15px] font-medium">{sentence(i.name)}<span className="shrink-0 text-[13px] font-normal text-calm">Show</span></summary><p className="pb-3.5 text-[15px] leading-[1.55]">{i.keep}</p></details></li>
            ))}</ul>
          </Section>
        )}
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
        {d.mind && d.mind.log.length > 0 && (
          <Section title="What NERV did">
            <Rows>{d.mind.log.slice(0, 6).map((l) => <li key={l.at} className="flex justify-between gap-5 py-3 text-[14px] leading-[1.5]"><span>{l.text}</span><span className="shrink-0 text-calm">{ago(l.at)}</span></li>)}</Rows>
          </Section>
        )}
      </div>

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
                      <button type="button" onClick={() => { choose(t.id); panel.current?.scrollIntoView({ block: 'center' }); }} className="flex w-full items-center justify-between gap-4 rounded-lg px-2 py-2.5 text-left text-[14px] hover:bg-white/5">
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
      <p className="mt-6 max-w-[64ch] text-[13px] leading-[1.55] text-calm">An AI makes this map from your own words, so it can be wrong. It never changes a mark. Your teachers can see it too.{d.mind && d.mind.answers > 0 && ` It has read ${plural(d.mind.answers, 'answer')}.`}</p>
    </>
  );
}

const NONE: readonly string[] = [];

/** With nothing chosen: what the agent thinks, and the way from here. */
function Plan({ d, steps, begun, joined, onJoin, onCoach }: { d: KnowledgeView; steps: Next[]; begun: boolean; joined: boolean; onJoin: () => void; onCoach: (a: CoachAsk) => void }) {
  const { mind } = d;
  const names = mind?.pattern?.ideas.flatMap((id) => d.ideas.find((i) => i.id === id)?.name ?? []) ?? [];
  return (
    <div className="flex-1 overflow-y-auto p-5">
      <h2 className="text-[14px] text-calm">From your coach{mind?.message && `, ${ago(mind.at).toLowerCase()}`}</h2>
      <p className="mt-1.5 font-montserrat text-[18px] font-bold leading-[1.4] tracking-[-0.01em]">
        {mind?.message || (begun ? 'Your map shows where you stand. Answer a few more questions, and I can tell you exactly which ideas to work on.' : 'This map is still dark. Answer a few questions, and it lights up with what you know. Or choose any topic, and I will teach it to you.')}
      </p>
      <p role="status" className={cn('text-[14px] text-calm', d.thinking && 'mt-3')}>{d.thinking ? 'Reading your latest answers. This takes a few seconds.' : ''}</p>
      {d.open && (
        <p className="mt-4 flex items-center justify-between gap-3 rounded-[10px] bg-white/[0.05] px-3.5 py-2.5 text-[14px]"><span className="min-w-0">You were talking about <span className="font-semibold">{d.open.idea}</span>.</span>
          <button type="button" className={cn(textLink, 'shrink-0')} onClick={() => onCoach({ topicId: d.open!.topicId, mode: 'teach', resume: d.open!.id })}>Go on</button></p>
      )}
      {steps.length > 0 ? (
        <>
          <h3 className="mt-6 text-[15px] font-semibold">Your route</h3>
          <ol className="mt-1 divide-y divide-white/10">
            {steps.map((n, i) => (
              <li key={n.go.topicId} className="flex gap-3 py-3.5">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-[13px] font-bold text-accent-on" aria-hidden>{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold leading-[1.35]">{sentence(n.idea)}</p>
                  <p className="mt-0.5 text-[14px] leading-[1.5] text-calm">{n.idea !== n.topic && `${sentence(n.topic)}. `}{n.why}</p>
                  <Button className="mt-2.5" size="sm" variant={i === 0 ? 'primary' : 'secondary'} aria-label={`Work on it with the coach: ${n.idea}`} onClick={() => onCoach(n.go)}>{i === 0 ? 'Start with the coach' : 'Work on it'}</Button>
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : <LinkButton className="mt-5" to="/practice">{begun ? 'Practise' : 'Answer the first question'}</LinkButton>}
      {mind?.pattern && names.length > 1 && (
        <div className="mt-4 rounded-[12px] border border-white/15 px-4 py-3.5">
          <h3 className="text-[15px] font-semibold">One thing behind {names.length} gaps</h3>
          <p className="mt-1 text-[14px] leading-[1.55] text-calm">{mind.pattern.text}</p>
          <button type="button" aria-pressed={joined} onClick={onJoin} className={cn(textLink, 'mt-2')}>{joined ? 'Hide them on the map' : 'Show them on the map'}</button>
          {joined && <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px] marker:text-calm-faint">{names.map((x) => <li key={x}>{sentence(x)}</li>)}</ul>}
        </div>
      )}
      {begun && steps.length > 0 && <p className="mt-5 flex flex-wrap gap-x-5 gap-y-2"><LinkButton size="sm" variant="secondary" to="/practice">Practise what I need most</LinkButton><LinkButton size="sm" variant="ghost" to="/practice?mode=mistakes">Go over my mistakes</LinkButton></p>}
    </div>
  );
}

function TopicPanel({ d, id, onChoose, change, onCoach }: { d: KnowledgeView; id: string; onChoose: (id: string | null) => void; onCoach: (a: CoachAsk) => void; change: (f: (d: KnowledgeView) => KnowledgeView) => void }) {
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
    <div>
      <button type="button" onClick={() => onChoose(null)} className="-ml-1 mb-2 inline-flex items-center gap-1.5 rounded px-1 text-[14px] text-calm hover:text-white"><ArrowLeft size={15} aria-hidden />Your route</button>
      <h2 className="font-montserrat text-[19px] font-bold leading-[1.25] tracking-[-0.01em]">{sentence(t.name)}</h2>
      <p className="mt-1 text-[14px] text-calm"><span className={STANDING[t.standing].className}>{STANDING[t.standing].label}</span>{t.attempts > 0 && `, ${plural(t.attempts, 'answer')}`}{t.safety && ', about safety'}{t.read && ', lesson read'}</p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button leftIcon={<GraduationCap size={16} aria-hidden />} onClick={() => onCoach({ topicId: id, mode: 'teach' })}>Teach me</Button>
        <Button variant="secondary" leftIcon={<HelpCircle size={16} aria-hidden />} onClick={() => onCoach({ topicId: id, mode: 'test' })}>Test me</Button>
        <LinkButton variant="secondary" leftIcon={<PenLine size={16} aria-hidden />} to={`/practice?topic=${encodeURIComponent(id)}`}>Practise</LinkButton>
        <Button variant="secondary" loading={drill.busy} leftIcon={<Mic size={16} aria-hidden />} onClick={() => drill.start({ kind: 'drill', focusTopic: id })}>Drill, aloud</Button>
      </div>
      <LinkButton size="sm" variant="ghost" className="mt-1.5 !px-1" leftIcon={<BookOpen size={15} aria-hidden />} to={`/lessons/${encodeURIComponent(id)}`}>Read the lesson</LinkButton>
      <Wrong className="mt-3">{drill.problem ?? drop.problem}</Wrong>
      {ideas.length ? (
        <ul className="mt-5 divide-y divide-white/10 border-t border-white/10">
          {ideas.map((i) => (
            <li key={i.id} className="py-3.5">
              <p className="flex items-baseline justify-between gap-3"><span className="text-[15px] font-medium leading-[1.4]">{sentence(i.name)}</span><span className={cn('shrink-0 text-[13px] font-medium', IDEA[i.state].className)}>{IDEA[i.state].label}</span></p>
              <p className="mt-1 text-[14px] leading-[1.5] text-calm">{i.note}</p>
              {i.quote && <p className="mt-1.5 border-l-2 border-white/20 pl-3 text-[14px] leading-[1.5] text-calm">You said: “{i.quote}”</p>}
              {i.keep && <p className="mt-1.5 text-[14px] leading-[1.5]"><span className="text-calm">Remember: </span>{i.keep}</p>}
              <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-calm">
                <button type="button" onClick={() => onCoach({ topicId: id, ideaId: i.id, mode: i.state === 'solid' ? 'test' : 'teach' })} aria-label={`${i.state === 'solid' ? 'Test me' : 'Work on it with the coach'}: ${i.name}`} className="rounded font-semibold text-white underline underline-offset-4">{i.state === 'solid' ? 'Test me' : 'Work on it'}</button>
                {i.also && <span>Also matters for <button type="button" onClick={() => onChoose(i.also!)} className="rounded text-white underline underline-offset-4">{name(i.also).toLowerCase()}</button></span>}
                <button type="button" onClick={() => void remove(i)} disabled={drop.busy} aria-label={`Not right: ${i.name}`} className="rounded underline underline-offset-4 hover:text-white">Not right?</button>
              </p>
            </li>
          ))}
        </ul>
      ) : <p className="mt-5 border-t border-white/10 pt-4 text-[14px] leading-[1.55] text-calm">{t.attempts ? 'No single ideas noted here yet. They appear after your next answers on this.' : 'You have not spoken about this yet. The coach can teach it to you from the start.'}</p>}
      {(under.length > 0 || over.length > 0) && <div className={cn('border-t border-white/10 pt-2', !ideas.length && 'mt-4')}>{links('Builds on', under)}{links('Helps with', over)}</div>}
    </div>
  );
}
