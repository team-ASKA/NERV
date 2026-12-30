/**
 * The training ground: a structured knowledge map of what NERV has learned about you,
 * with a coach beside it. The panel shows mastery summary, your route, a topic, or the coach.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  HelpCircle,
  Lightbulb,
  Mic,
  PenLine,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { CoachView, Idea, KnowledgeView } from '../../../shared/views';
import { AREAS } from '../../../shared/rounds';
import { api } from '../../api/client';
import { useAction, useApi } from '../../api/useApi';
import { Shell } from '../../components/Shell';
import { IDEA, LinkButton, PageTitle, ROUND, Section, Stale, Wrong, ago, pending, plural, sentence, textLink } from '../../components/parts';
import { IconTile, KpiCard, Pill, ROUND_META, SafetyPill, SegmentedBar, StandingPill, TONE, type Tone } from '../../components/visual';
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

const IDEA_TONE: Record<Idea['state'], Tone> = { solid: 'emerald', shaky: 'amber', gap: 'rose' };

function Content({ d, change, reload, again }: { d: KnowledgeView; change: (f: (d: KnowledgeView) => KnowledgeView) => void; reload: () => Promise<void>; again: () => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [asked, setAsked] = useState<CoachAsk | null>(null);
  const [about, setAbout] = useState<CoachView | null>(null);
  const [joined, setJoined] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const steps = useMemo(() => route(d), [d]);
  const begun = d.topics.some((t) => t.attempts > 0);

  const strongTopics = d.topics.filter((t) => t.standing === 'strong').length;
  const weakTopics = d.topics.filter((t) => t.standing === 'weak').length;
  const solidIdeas = d.ideas.filter((i) => i.state === 'solid').length;
  const shakyIdeas = d.ideas.filter((i) => i.state === 'shaky').length;
  const gapIdeas = d.ideas.filter((i) => i.state === 'gap').length;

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
      {/* Quick visual summary strip (Ref 3/4 style KPI cards) */}
      <div className="settle mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          label="Topics strong"
          value={`${strongTopics}/${d.topics.length}`}
          badge="Map"
          tone="emerald"
          note={weakTopics > 0 ? `${plural(weakTopics, 'topic')} need work` : begun ? 'Keep answering' : 'Answer to start'}
          progress={{ value: strongTopics, max: Math.max(1, d.topics.length), caption: `${Math.round((strongTopics / Math.max(1, d.topics.length)) * 100)}% mastered` }}
        />
        <KpiCard
          label="Ideas solid"
          value={solidIdeas}
          badge="Agent"
          tone="blue"
          note={d.ideas.length > 0 ? `Out of ${plural(d.ideas.length, 'idea')} mapped` : 'Mapped from answers'}
          progress={{ value: solidIdeas, max: Math.max(1, d.ideas.length), caption: d.ideas.length > 0 ? `${Math.round((solidIdeas / d.ideas.length) * 100)}% solid` : '0% mapped' }}
        />
        <KpiCard
          label="Needs attention"
          value={shakyIdeas + gapIdeas}
          badge="Coach"
          tone="amber"
          note={gapIdeas > 0 ? `${gapIdeas} missing · ${shakyIdeas} shaky` : shakyIdeas > 0 ? `${shakyIdeas} shaky ideas` : 'Nothing flagged yet'}
          progress={{ value: shakyIdeas + gapIdeas, max: Math.max(1, d.ideas.length), caption: gapIdeas > 0 ? `${gapIdeas} gap${gapIdeas === 1 ? '' : 's'} to close` : 'All clear' }}
        />
        <KpiCard
          label="Answers read"
          value={d.mind?.answers ?? 0}
          badge="Live"
          tone="violet"
          note={d.thinking ? 'Updating map now…' : 'By the learning agent'}
          progress={{ value: Math.min(20, d.mind?.answers ?? 0), max: 20, caption: (d.mind?.answers ?? 0) >= 20 ? 'Rich profile built' : `${d.mind?.answers ?? 0} of 20 to calibrate` }}
        />
      </div>

      {/* Main split workspace: crisp structured map + right coach/topic panel */}
      <div className="settle settle-1 mt-4 overflow-hidden rounded-[18px] border border-border bg-surface shadow-[var(--lift)] lg:grid lg:h-[calc(100dvh-260px)] lg:max-h-[820px] lg:min-h-[580px] lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-h-0 flex-col">
          <KnowledgeMap
            data={d}
            chosen={picked}
            idea={about?.ideaId ?? asked?.ideaId}
            joined={joined && pattern ? pattern.ideas : NONE}
            onChoose={(id) => { choose(id); toPanel(); }}
            className={cn('w-full flex-1 lg:min-h-0', asked ? 'max-lg:max-h-[260px]' : 'max-lg:max-h-[62dvh]')}
          />
        </div>
        <div ref={panel} className="flex min-h-0 scroll-mt-16 flex-col border-border bg-surface max-lg:border-t lg:border-l">
          <div className="border-b border-border bg-primary/50 px-4 py-2.5">
            <Select aria-label="Go to a topic" value={picked ?? ''} onChange={(e) => { choose(e.target.value || null); if (e.target.value) toPanel(); }} className="!h-9 w-full !bg-surface !text-[13px]">
              <option value="">Jump to any topic…</option>
              {AREAS.map((a) => <optgroup key={a} label={ROUND[a]}>{d.topics.filter((t) => t.round === a).map((t) => <option key={t.id} value={t.id}>{sentence(t.name)}</option>)}</optgroup>)}
            </Select>
          </div>
          {asked ? (
            <Coach key={`${asked.topicId}${asked.ideaId}${asked.mode}${asked.resume}`} ask={asked} name={d.ideas.find((i) => i.id === asked.ideaId)?.name ?? d.topics.find((t) => t.id === asked.topicId)?.name ?? ''} next={after ?? null} onView={heard} onClose={close} onNext={(a) => { again(); void reload(); coach(a); }} />
          ) : picked ? (
            <div className="flex-1 overflow-y-auto p-5"><TopicPanel key={picked} d={d} id={picked} onChoose={choose} change={change} onCoach={coach} /></div>
          ) : (
            <Plan d={d} steps={steps} begun={begun} joined={joined} onJoin={() => setJoined((j) => !j)} onCoach={coach} />
          )}
        </div>
      </div>
      <div className="mt-3"><MapKey /></div>

      {/* Insight cards grid */}
      <div className="grid gap-x-8 gap-y-2 lg:grid-cols-2">
        {kept.length > 0 && (
          <Section title="Worth remembering" note="From your talks with the coach. Say it to yourself first, then open it.">
            <ul className="space-y-2">{kept.slice(0, 8).map((i) => (
              <li key={i.id} className="overflow-hidden rounded-[12px] border border-border bg-surface shadow-[var(--lift)]">
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[14px] font-medium hover:bg-primary/50">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <IconTile icon={Lightbulb} tone="amber" size="sm" />
                      <span className="truncate">{sentence(i.name)}</span>
                    </span>
                    <Pill tone="slate" className="shrink-0 group-open:hidden">Show</Pill>
                    <Pill tone="violet" className="hidden shrink-0 group-open:inline-flex">Hide</Pill>
                  </summary>
                  <p className="border-t border-border bg-primary/40 px-4 py-3 text-[14px] leading-[1.55] text-white">{i.keep}</p>
                </details>
              </li>
            ))}</ul>
          </Section>
        )}
        {better.length > 0 && (
          <Section title="What got better">
            <ul className="space-y-2">{better.slice(0, 5).map((i) => (
              <li key={i.id} className="flex items-center gap-3 rounded-[12px] border border-border bg-surface px-4 py-3 shadow-[var(--lift)]">
                <IconTile icon={TrendingUp} tone="emerald" size="sm" />
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-white">{sentence(i.name)}</span>
                  <span className="mt-0.5 block text-[13px] text-calm">{IDEA[i.first].label} before → <span className="font-medium text-[rgb(var(--hue-emerald))]">solid now</span></span>
                </div>
                <Pill tone="emerald" icon={CheckCircle2}>Solid</Pill>
              </li>
            ))}</ul>
          </Section>
        )}
        {d.mind && d.mind.habits.length > 0 && (
          <Section title="How you answer">
            <ul className="space-y-2">{d.mind.habits.map((h) => (
              <li key={h.text} className="flex items-center justify-between gap-3 rounded-[12px] border border-border bg-surface px-4 py-3 shadow-[var(--lift)]">
                <span className="text-[14px] leading-[1.45] text-white">{sentence(h.text)}</span>
                <Pill tone={h.good ? 'emerald' : 'amber'} className="shrink-0">{h.good ? 'Keep it' : 'Change it'}</Pill>
              </li>
            ))}</ul>
          </Section>
        )}
        {d.mind && d.mind.log.length > 0 && (
          <Section title="What NERV did">
            <ul className="space-y-2">{d.mind.log.slice(0, 6).map((l) => (
              <li key={l.at} className="flex items-center gap-3 rounded-[12px] border border-border bg-surface px-4 py-3 shadow-[var(--lift)]">
                <IconTile icon={Activity} tone="violet" size="sm" />
                <span className="min-w-0 flex-1 text-[13px] leading-[1.45] text-white">{l.text}</span>
                <span className="shrink-0 text-[12px] text-calm-faint">{ago(l.at)}</span>
              </li>
            ))}</ul>
          </Section>
        )}
      </div>

      {/* All topics accordion cards */}
      <Section title="All topics">
        <div className="space-y-2.5">
          {AREAS.map((a) => {
            const own = d.topics.filter((t) => t.round === a);
            const meta = ROUND_META[a];
            const strong = own.filter((t) => t.standing === 'strong').length;
            return own.length > 0 && (
              <details key={a} className="group overflow-hidden rounded-[14px] border border-border bg-surface shadow-[var(--lift)]">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3.5 hover:bg-primary/40">
                  <span className="flex items-center gap-3">
                    <IconTile icon={meta.icon} tone={meta.tone} size="sm" />
                    <span>
                      <span className="block text-[15px] font-semibold text-white">{ROUND[a]}</span>
                      <span className="tnum block text-[12px] text-calm">{strong} of {own.length} strong</span>
                    </span>
                  </span>
                  <div className="hidden w-28 sm:block">
                    <SegmentedBar value={strong} max={own.length} segments={8} tone={meta.tone} label={ROUND[a]} />
                  </div>
                </summary>
                <div className="grid gap-1.5 border-t border-border p-3 sm:grid-cols-2 lg:grid-cols-3">
                  {own.map((t) => {
                    const n = d.ideas.filter((i) => i.topicId === t.id).length;
                    return (
                      <button key={t.id} type="button" onClick={() => { choose(t.id); panel.current?.scrollIntoView({ block: 'center' }); }} className="flex items-center justify-between gap-3 rounded-[10px] border border-border bg-primary/50 px-3 py-2 text-left text-[13px] transition-colors hover:border-border-strong hover:bg-surface">
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-white">{sentence(t.name)}</span>
                          {n > 0 && <span className="block text-[11px] text-calm">{plural(n, 'idea')}</span>}
                        </span>
                        <StandingPill standing={t.standing} short className="shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </details>
            );
          })}
        </div>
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
      <div className="rounded-[14px] border border-[rgb(var(--edge-violet))] bg-[rgb(var(--tint-violet))]/60 p-4">
        <div className="flex items-center gap-2">
          <Pill tone="violet" icon={Sparkles}>Coach</Pill>
          {mind?.message && <span className="text-[12px] text-calm">{ago(mind.at)}</span>}
        </div>
        <p className="mt-2.5 text-[15px] font-medium leading-[1.5] text-white">
          {mind?.message || (begun ? 'Your map shows where you stand. Answer a few more questions, and I can tell you exactly which ideas to work on.' : 'This map is ready to light up. Answer a few questions, or pick any topic on the left and I will teach it to you.')}
        </p>
        {d.thinking && <p role="status" className="mt-2 text-[12px] font-medium text-[rgb(var(--hue-violet))]">Reading your latest answers…</p>}
      </div>

      {d.open && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-[12px] border border-[rgb(var(--edge-amber))] bg-[rgb(var(--tint-amber))]/60 px-3.5 py-2.5 text-[13px]">
          <span className="min-w-0 text-white">You were talking about <span className="font-semibold">{d.open.idea}</span>.</span>
          <button type="button" className={cn(textLink, 'shrink-0 !text-[13px]')} onClick={() => onCoach({ topicId: d.open!.topicId, mode: 'teach', resume: d.open!.id })}>Go on</button>
        </div>
      )}

      {steps.length > 0 ? (
        <>
          <h3 className="mt-5 text-[13px] font-semibold uppercase tracking-wide text-calm-faint">Your route</h3>
          <ol className="mt-2.5 space-y-2.5">
            {steps.map((n, i) => (
              <li key={n.go.topicId} className="rounded-[12px] border border-border bg-primary/50 p-3.5 transition-colors hover:border-border-strong">
                <div className="flex gap-3">
                  <span className={cn('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold', i === 0 ? 'bg-accent text-accent-on' : 'border border-border-strong bg-surface text-white')} aria-hidden>{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold leading-[1.35] text-white">{sentence(n.idea)}</p>
                    <p className="mt-0.5 text-[13px] leading-[1.45] text-calm">{n.idea !== n.topic && `${sentence(n.topic)} · `}{n.why}</p>
                    <Button className="mt-2.5" size="sm" variant={i === 0 ? 'primary' : 'secondary'} aria-label={`Work on it with the coach: ${n.idea}`} onClick={() => onCoach(n.go)} rightIcon={i === 0 ? <ArrowRight size={14} aria-hidden /> : undefined}>{i === 0 ? 'Start with the coach' : 'Work on it'}</Button>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <div className="mt-5 rounded-[12px] border border-border bg-primary/40 p-4">
          <p className="text-[13px] leading-[1.5] text-calm">Start by answering one quick question or picking any topic card on the map.</p>
          <LinkButton className="mt-3" size="sm" to="/practice" rightIcon={<ArrowRight size={14} aria-hidden />}>{begun ? 'Practise' : 'Answer the first question'}</LinkButton>
        </div>
      )}

      {mind?.pattern && names.length > 1 && (
        <div className="mt-4 rounded-[12px] border border-[rgb(var(--edge-rose))] bg-[rgb(var(--tint-rose))]/50 px-4 py-3.5">
          <h3 className="text-[14px] font-semibold text-white">One thing behind {names.length} gaps</h3>
          <p className="mt-1 text-[13px] leading-[1.5] text-calm">{mind.pattern.text}</p>
          <button type="button" aria-pressed={joined} onClick={onJoin} className={cn(textLink, 'mt-2 !text-[13px]')}>{joined ? 'Hide them on the map' : 'Show them on the map'}</button>
          {joined && <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-white marker:text-calm-faint">{names.map((x) => <li key={x}>{sentence(x)}</li>)}</ul>}
        </div>
      )}
      {begun && steps.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-2 border-t border-border pt-4">
          <LinkButton size="sm" variant="secondary" to="/practice">Practise what I need most</LinkButton>
          <LinkButton size="sm" variant="ghost" to="/practice?mode=mistakes">Go over my mistakes</LinkButton>
        </div>
      )}
    </div>
  );
}

function TopicPanel({ d, id, onChoose, change, onCoach }: { d: KnowledgeView; id: string; onChoose: (id: string | null) => void; onCoach: (a: CoachAsk) => void; change: (f: (d: KnowledgeView) => KnowledgeView) => void }) {
  const t = d.topics.find((x) => x.id === id);
  const drill = useStart();
  const ask = useConfirm();
  const drop = useAction();
  if (!t) return null;
  const meta = ROUND_META[t.round];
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
  return (
    <div>
      <button type="button" onClick={() => onChoose(null)} className="-ml-1 mb-3 inline-flex items-center gap-1.5 rounded px-1 text-[13px] font-medium text-calm hover:text-white"><ArrowLeft size={14} aria-hidden />Your route</button>

      {/* Tinted topic hero card */}
      <div className={cn('rounded-[14px] border p-4', TONE[t.safety ? 'rose' : meta.tone].soft, TONE[t.safety ? 'rose' : meta.tone].border)}>
        <div className="flex items-start gap-3">
          <IconTile icon={t.safety ? ShieldAlert : meta.icon} tone={t.safety ? 'rose' : meta.tone} size="md" className="!bg-surface" />
          <div className="min-w-0 flex-1">
            <h2 className="font-montserrat text-[17px] font-bold leading-[1.25] tracking-[-0.01em] text-white">{sentence(t.name)}</h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <StandingPill standing={t.standing} short />
              {t.safety && <SafetyPill />}
              {t.attempts > 0 && <Pill tone="slate">{plural(t.attempts, 'answer')}</Pill>}
              {t.read && <Pill tone="emerald">Read</Pill>}
            </div>
          </div>
        </div>
      </div>

      {/* 2x2 action grid */}
      <div className="mt-3.5 grid grid-cols-2 gap-2">
        <Button leftIcon={<GraduationCap size={16} aria-hidden />} onClick={() => onCoach({ topicId: id, mode: 'teach' })}>Teach me</Button>
        <Button variant="secondary" leftIcon={<HelpCircle size={16} aria-hidden />} onClick={() => onCoach({ topicId: id, mode: 'test' })}>Test me</Button>
        <LinkButton variant="secondary" leftIcon={<PenLine size={16} aria-hidden />} to={`/practice?topic=${encodeURIComponent(id)}`}>Practise</LinkButton>
        <Button variant="secondary" loading={drill.busy} leftIcon={<Mic size={16} aria-hidden />} onClick={() => drill.start({ kind: 'drill', focusTopic: id })}>Drill, aloud</Button>
      </div>
      <LinkButton size="sm" variant="ghost" className="mt-1.5 !px-1.5" leftIcon={<BookOpen size={15} aria-hidden />} to={`/lessons/${encodeURIComponent(id)}`}>Read the lesson</LinkButton>
      <Wrong className="mt-2">{drill.problem ?? drop.problem}</Wrong>

      {ideas.length ? (
        <ul className="mt-4 space-y-2.5 border-t border-border pt-4">
          {ideas.map((i) => {
            const tone = IDEA_TONE[i.state];
            return (
              <li key={i.id} className={cn('rounded-[12px] border border-border bg-primary/40 p-3.5 border-l-[3px]', i.state === 'solid' ? 'border-l-[#10B981]' : i.state === 'shaky' ? 'border-l-[#F59E0B]' : 'border-l-[#F43F5E]')}>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[14px] font-semibold leading-[1.35] text-white">{sentence(i.name)}</span>
                  <Pill tone={tone} className="shrink-0">{IDEA[i.state].label}</Pill>
                </div>
                {i.note && <p className="mt-1.5 text-[13px] leading-[1.5] text-calm">{i.note}</p>}
                {i.quote && <p className="mt-2 rounded-lg border border-border bg-surface px-3 py-2 text-[13px] italic leading-[1.45] text-calm">“{i.quote}”</p>}
                {i.keep && <p className="mt-2 text-[13px] leading-[1.45] text-white"><span className="font-medium text-calm">Remember: </span>{i.keep}</p>}
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-calm">
                  <button type="button" onClick={() => onCoach({ topicId: id, ideaId: i.id, mode: i.state === 'solid' ? 'test' : 'teach' })} aria-label={`${i.state === 'solid' ? 'Test me' : 'Work on it with the coach'}: ${i.name}`} className="rounded font-semibold text-white underline underline-offset-4">{i.state === 'solid' ? 'Test me' : 'Work on it'}</button>
                  {i.also && <span>Also helps <button type="button" onClick={() => onChoose(i.also!)} className="rounded text-white underline underline-offset-4">{name(i.also).toLowerCase()}</button></span>}
                  <button type="button" onClick={() => void remove(i)} disabled={drop.busy} aria-label={`Not right: ${i.name}`} className="ml-auto rounded underline underline-offset-4 hover:text-white">Not right?</button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-4 rounded-[12px] border border-dashed border-border-strong bg-primary/30 p-4 text-[13px] leading-[1.5] text-calm">
          {t.attempts ? 'No single ideas noted here yet. They appear after your next answers on this.' : 'You have not spoken about this yet. The coach can teach it to you from the start.'}
        </div>
      )}

      {(under.length > 0 || over.length > 0) && (
        <div className="mt-4 space-y-2.5 border-t border-border pt-4">
          {under.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-calm-faint">Builds on</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {under.map((x) => (
                  <button key={x} type="button" onClick={() => onChoose(x)} className="rounded-full border border-[rgb(var(--edge-blue))] bg-[rgb(var(--tint-blue))] px-2.5 py-0.5 text-[12px] font-medium text-[rgb(var(--hue-blue))] hover:opacity-85">
                    {name(x)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {over.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-calm-faint">Helps with</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {over.map((x) => (
                  <button key={x} type="button" onClick={() => onChoose(x)} className="rounded-full border border-[rgb(var(--edge-emerald))] bg-[rgb(var(--tint-emerald))] px-2.5 py-0.5 text-[12px] font-medium text-[rgb(var(--hue-emerald))] hover:opacity-85">
                    {name(x)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
