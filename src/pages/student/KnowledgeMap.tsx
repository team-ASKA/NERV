/**
 * What a student knows, as a crisp structured knowledge map:
 * - Three color-coded area zones on a clean dot-grid canvas (zero overlapping blobs or clipped labels).
 * - Topic pills showing standing icon, optional safety shield, route badge (1, 2, 3), and mini idea dots.
 * - Dynamic SVG dependency curves shown ONLY for the active/hovered topic, the coach's route,
 *   or a shared pattern — eliminating visual spaghetti while making relationships crystal clear.
 * - Toggle between Map view and a filterable Card Grid view.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  LayoutGrid,
  Network,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { Idea, KnowledgeView } from '../../../shared/views';
import { AREAS, type Area } from '../../../shared/rounds';
import { IDEA, ROUND, STANDING, plural, sentence } from '../../components/parts';
import { IconTile, ROUND_META, SegmentedBar, StandingPill, TONE } from '../../components/visual';
import { cn } from '../../lib/cn';

type Topic = KnowledgeView['topics'][number];

const SHORT: Record<string, string> = {
  'forces, moments and stability': 'Forces & stability',
  'speed, distance and simple calculation': 'Speed & distance',
  'electrical machines and supply': 'Electrical supply',
  'motors, generators and transformers': 'Motors & generators',
  'direction, angles and the globe': 'Direction & globe',
  'corrosion and everyday chemistry': 'Corrosion & chemistry',
  'laws of motion and gravity': 'Motion & gravity',
  'spoken English and clear explanation': 'Clear speaking',
  'departments and ranks on board': 'Departments & ranks',
  'merchant navy and Indian Navy': 'Merchant vs Indian Navy',
  'enclosed space safety': 'Enclosed spaces',
  'an unsafe instruction from a senior': 'Unsafe order',
  'watchkeeping and fatigue': 'Watchkeeping & fatigue',
  'seas, straits and canals': 'Seas & canals',
  'the coast and ports of India': 'Ports of India',
  'school, marks and subjects': 'School & marks',
  'strengths and weaknesses': 'Strengths & gaps',
  'why the merchant navy': 'Why merchant navy',
  'the chosen department': 'Chosen department',
  'months away from home': 'Months away',
  'discipline and authority': 'Discipline & authority',
  'teamwork with different people': 'Teamwork',
  'health, fitness and habits': 'Fitness & habits',
  'knowledge of the company': 'The company',
  'plan if not selected': 'If not selected',
  'long-term commitment': 'Long-term plans',
  'pumps and refrigeration': 'Pumps & cooling',
  'marine diesel engines': 'Diesel engines',
  'basic ship language': 'Ship language',
  'ship types and cargo': 'Ship types & cargo',
  'the main conventions': 'Main conventions',
  'protecting the sea': 'Protecting the sea',
  'hobbies and interests': 'Hobbies & interests',
};
const shortName = (t: Topic) => SHORT[t.name] ?? sentence(t.name);

const STANDING_DOT: Record<Topic['standing'], string> = {
  strong: 'bg-[#10B981] text-[#fff]',
  building: 'bg-[#3B82F6] text-[#fff]',
  weak: 'bg-[#F59E0B] text-[#fff]',
  early: 'bg-[rgb(var(--hue-slate))] text-black',
  unseen: 'border border-border-strong bg-surface',
};

const IDEA_DOT: Record<Idea['state'], string> = {
  solid: 'bg-[#10B981]',
  shaky: 'bg-[#F59E0B]',
  gap: 'bg-[#F43F5E]',
};

/** Weak and focus topics first inside each zone so urgent items sit at the top. */
const STANDING_SORT: Record<Topic['standing'], number> = {
  weak: 1,
  early: 2,
  building: 3,
  strong: 4,
  unseen: 5,
};

interface Curve {
  key: string;
  d: string;
  kind: 'in' | 'out' | 'route' | 'pattern';
}

export interface MapProps {
  data: KnowledgeView;
  chosen: string | null;
  /** The idea that is worked on right now. */
  idea?: string | null;
  /** Ideas that one misunderstanding joins, while they are shown. */
  joined: readonly string[];
  onChoose: (topicId: string) => void;
  /** Controlled externally if provided. */
  className?: string;
}

export function KnowledgeMap({ data, chosen, idea, joined, onChoose, className }: MapProps) {
  const [filter, setFilter] = useState<'all' | Area>('all');
  const [mode, setMode] = useState<'map' | 'grid'>('map');
  const [hovered, setHovered] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef(new Map<string, HTMLButtonElement>());
  const [curves, setCurves] = useState<Curve[]>([]);
  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const active = hovered ?? chosen;

  const focusOrder = useMemo(
    () => new Map((data.mind?.focus ?? []).map((f, i) => [f.topicId, i + 1])),
    [data.mind],
  );
  const focusRoute = useMemo(
    () => (data.mind?.focus ?? []).map((f) => f.topicId),
    [data.mind],
  );

  const ideasOf = useMemo(() => {
    const m = new Map<string, Idea[]>();
    for (const i of data.ideas) m.set(i.topicId, [...(m.get(i.topicId) ?? []), i]);
    return m;
  }, [data.ideas]);

  /** Topics linked by the currently toggled misunderstanding pattern. */
  const joinedTopics = useMemo(() => {
    if (!joined.length) return new Set<string>();
    const idSet = new Set(joined);
    return new Set(data.ideas.filter((i) => idSet.has(i.id)).map((i) => i.topicId));
  }, [joined, data.ideas]);

  const activeIdeaTopic = useMemo(() => {
    if (!idea) return null;
    return data.ideas.find((i) => i.id === idea)?.topicId ?? null;
  }, [idea, data.ideas]);

  const related = useMemo(() => {
    const incoming = new Set<string>();
    const outgoing = new Set<string>();
    if (!active) return { incoming, outgoing, any: new Set<string>() };
    for (const [a, b] of data.links) {
      if (b === active) incoming.add(a);
      if (a === active) outgoing.add(b);
    }
    return { incoming, outgoing, any: new Set([...incoming, ...outgoing, active]) };
  }, [active, data.links]);

  const visibleAreas = useMemo(
    () => (filter === 'all' ? AREAS : AREAS.filter((a) => a === filter)),
    [filter],
  );

  const topicsByArea = useMemo(() => {
    const out = new Map<Area, Topic[]>();
    for (const a of AREAS) {
      const list = data.topics
        .filter((t) => t.round === a)
        .sort((x, y) => {
          const fx = focusOrder.get(x.id) ?? 99;
          const fy = focusOrder.get(y.id) ?? 99;
          if (fx !== fy) return fx - fy;
          const sx = STANDING_SORT[x.standing];
          const sy = STANDING_SORT[y.standing];
          if (sx !== sy) return sx - sy;
          return (ideasOf.get(y.id)?.length ?? 0) - (ideasOf.get(x.id)?.length ?? 0);
        });
      out.set(a, list);
    }
    return out;
  }, [data.topics, focusOrder, ideasOf]);

  const recomputeCurves = useCallback(() => {
    const root = canvasRef.current;
    if (!root || mode !== 'map') {
      setCurves([]);
      return;
    }
    const base = root.getBoundingClientRect();
    setCanvasSize({ w: Math.max(1, root.scrollWidth), h: Math.max(1, root.scrollHeight) });

    const centerOf = (id: string) => {
      const el = nodeRefs.current.get(id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        x: r.left - base.left + root.scrollLeft + r.width / 2,
        y: r.top - base.top + root.scrollTop + r.height / 2,
        l: r.left - base.left + root.scrollLeft,
        r: r.right - base.left + root.scrollLeft,
        t: r.top - base.top + root.scrollTop,
        b: r.bottom - base.top + root.scrollTop,
      };
    };

    type Box = { x: number; y: number; l: number; r: number; t: number; b: number };
    const anchorPair = (a: Box, b: Box) => {
      if (Math.abs(a.y - b.y) < 18) {
        return a.x < b.x
          ? [{ x: a.r, y: a.y }, { x: b.l, y: b.y }] as const
          : [{ x: a.l, y: a.y }, { x: b.r, y: b.y }] as const;
      }
      return a.y < b.y
        ? [{ x: a.x, y: a.b }, { x: b.x, y: b.t }] as const
        : [{ x: a.x, y: a.t }, { x: b.x, y: b.b }] as const;
    };

    const bezier = (pa: Box, pb: Box, lift = 28) => {
      const [a, b] = anchorPair(pa, pb);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = (-dy / dist) * Math.min(lift, dist * 0.14);
      const ny = (dx / dist) * Math.min(lift, dist * 0.14);
      return `M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${((a.x + b.x) / 2 + nx).toFixed(1)},${((a.y + b.y) / 2 + ny).toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
    };

    const list: Curve[] = [];

    if (joinedTopics.size > 1) {
      const pts = [...joinedTopics].flatMap((id) => {
        const c = centerOf(id);
        return c ? [{ id, ...c }] : [];
      });
      for (let i = 1; i < pts.length; i++) {
        list.push({
          key: `p-${pts[i - 1]!.id}-${pts[i]!.id}`,
          d: bezier(pts[i - 1]!, pts[i]!, 32),
          kind: 'pattern',
        });
      }
    }

    if (active) {
      for (const [a, b] of data.links) {
        if (a !== active && b !== active) continue;
        const pa = centerOf(a);
        const pb = centerOf(b);
        if (!pa || !pb) continue;
        list.push({
          key: `${a}>${b}`,
          d: bezier(pa, pb, 24),
          kind: b === active ? 'in' : 'out',
        });
      }
    } else if (focusRoute.length > 1) {
      const pts = focusRoute.flatMap((id) => {
        const c = centerOf(id);
        return c ? [{ id, ...c }] : [];
      });
      for (let i = 1; i < pts.length; i++) {
        list.push({
          key: `r-${pts[i - 1]!.id}-${pts[i]!.id}`,
          d: bezier(pts[i - 1]!, pts[i]!, 30),
          kind: 'route',
        });
      }
    }

    setCurves(list);
  }, [active, data.links, focusRoute, joinedTopics, mode]);

  useLayoutEffect(() => {
    recomputeCurves();
  }, [recomputeCurves, filter, data.topics, chosen, hovered]);

  useEffect(() => {
    const root = canvasRef.current;
    if (!root) return;
    const ro = new ResizeObserver(() => recomputeCurves());
    ro.observe(root);
    window.addEventListener('resize', recomputeCurves);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', recomputeCurves);
    };
  }, [recomputeCurves]);

  const setNodeRef = useCallback((id: string, el: HTMLButtonElement | null) => {
    if (el) nodeRefs.current.set(id, el);
    else nodeRefs.current.delete(id);
  }, []);

  return (
    <div className={cn('flex flex-col overflow-hidden bg-surface', className)}>
      {/* Clean top toolbar: area pills + Map/Grid toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by area">
          <button
            type="button"
            onClick={() => setFilter('all')}
            aria-pressed={filter === 'all'}
            className={cn(
              'rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors',
              filter === 'all'
                ? 'bg-white text-black'
                : 'border border-border bg-primary text-calm hover:text-white',
            )}
          >
            All ({data.topics.length})
          </button>
          {AREAS.map((a) => {
            const meta = ROUND_META[a];
            const Icon = meta.icon;
            const list = topicsByArea.get(a) ?? [];
            const strong = list.filter((t) => t.standing === 'strong').length;
            const on = filter === a;
            return (
              <button
                key={a}
                type="button"
                onClick={() => setFilter(on ? 'all' : a)}
                aria-pressed={on}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors',
                  on
                    ? cn(TONE[meta.tone].soft, TONE[meta.tone].border, TONE[meta.tone].text)
                    : 'border-border bg-primary text-calm hover:text-white',
                )}
              >
                <Icon size={12} className={on ? TONE[meta.tone].text : 'text-calm-faint'} aria-hidden />
                <span>{meta.short}</span>
                <span className="tnum opacity-70">{strong}/{list.length}</span>
              </button>
            );
          })}
        </div>

        <div className="inline-flex rounded-lg border border-border bg-primary p-0.5" role="group" aria-label="View mode">
          <button
            type="button"
            onClick={() => setMode('map')}
            aria-pressed={mode === 'map'}
            className={cn(
              'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors',
              mode === 'map' ? 'bg-surface text-white shadow-sm' : 'text-calm hover:text-white',
            )}
          >
            <Network size={13} aria-hidden />
            Map
          </button>
          <button
            type="button"
            onClick={() => setMode('grid')}
            aria-pressed={mode === 'grid'}
            className={cn(
              'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors',
              mode === 'grid' ? 'bg-surface text-white shadow-sm' : 'text-calm hover:text-white',
            )}
          >
            <LayoutGrid size={13} aria-hidden />
            Cards
          </button>
        </div>
      </div>

      {/* Main dot-grid workspace */}
      <div
        ref={canvasRef}
        className="map-sea relative flex-1 overflow-y-auto p-3.5 sm:p-5"
        role="group"
        aria-label="Map of your topics"
      >
        {/* Dynamic connection overlay (shown clearly above cards only for active topic, coach route, or pattern) */}
        {mode === 'map' && curves.length > 0 && (
          <svg
            width={canvasSize.w}
            height={canvasSize.h}
            className={cn('pointer-events-none absolute left-0 top-0', active || joinedTopics.size > 1 ? 'z-[3]' : 'z-[1]')}
            aria-hidden="true"
          >
            <defs>
              <marker id="map-arrow-in" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M1,1 L7,4 L1,7" fill="none" stroke="rgb(var(--hue-blue))" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </marker>
              <marker id="map-arrow-out" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M1,1 L7,4 L1,7" fill="none" stroke="rgb(var(--hue-emerald))" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </marker>
            </defs>
            {curves.map((c) => {
              const stroke =
                c.kind === 'in'
                  ? 'rgb(var(--hue-blue))'
                  : c.kind === 'out'
                    ? 'rgb(var(--hue-emerald))'
                    : c.kind === 'pattern'
                      ? 'rgb(var(--hue-rose))'
                      : 'rgb(var(--signal))';
              return (
                <path
                  key={c.key}
                  d={c.d}
                  fill="none"
                  stroke={stroke}
                  strokeOpacity={c.kind === 'route' ? 0.5 : 0.72}
                  strokeWidth={c.kind === 'pattern' ? 2.2 : 1.9}
                  strokeDasharray={c.kind === 'route' || c.kind === 'pattern' ? '6 5' : undefined}
                  strokeLinecap="round"
                  markerEnd={c.kind === 'in' ? 'url(#map-arrow-in)' : c.kind === 'out' ? 'url(#map-arrow-out)' : undefined}
                  className={c.kind === 'route' ? 'map-flow' : undefined}
                />
              );
            })}
          </svg>
        )}

        {mode === 'map' ? (
          <div className="relative z-[2] space-y-4">
            {visibleAreas.map((a) => {
              const meta = ROUND_META[a];
              const list = topicsByArea.get(a) ?? [];
              if (!list.length) return null;
              const strong = list.filter((t) => t.standing === 'strong').length;
              const weak = list.filter((t) => t.standing === 'weak').length;
              const areaIdeas = list.flatMap((t) => ideasOf.get(t.id) ?? []);
              const solidCount = areaIdeas.filter((i) => i.state === 'solid').length;
              const gapCount = areaIdeas.filter((i) => i.state === 'gap').length;

              return (
                <section
                  key={a}
                  className="rounded-[16px] border border-border bg-surface/95 p-3.5 shadow-[var(--lift)] backdrop-blur-sm sm:p-4"
                  aria-label={ROUND[a]}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                    <div className="flex items-center gap-2.5">
                      <IconTile icon={meta.icon} tone={meta.tone} size="sm" />
                      <div>
                        <h3 className="text-[14px] font-semibold leading-tight text-white">{ROUND[a]}</h3>
                        <p className="tnum mt-0.5 text-[12px] text-calm">
                          {strong} of {list.length} strong
                          {weak > 0 && <span className="text-[rgb(var(--hue-amber))]"> · {weak} need work</span>}
                          {areaIdeas.length > 0 && (
                            <span className="text-calm-faint">
                              {' '}· {solidCount} solid{gapCount > 0 ? `, ${gapCount} missing` : ''}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                    <div className="w-28 shrink-0">
                      <SegmentedBar value={strong} max={list.length} segments={8} tone={meta.tone} label={`${ROUND[a]} mastery`} />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {list.map((t) => {
                      const own = ideasOf.get(t.id) ?? [];
                      const on = t.id === chosen;
                      const isHot = t.id === activeIdeaTopic || joinedTopics.has(t.id);
                      const isIn = related.incoming.has(t.id);
                      const isOut = related.outgoing.has(t.id);
                      const place = focusOrder.get(t.id);
                      const dimmed = Boolean(active) && !related.any.has(t.id) && !isHot;

                      return (
                        <button
                          key={t.id}
                          ref={(el) => setNodeRef(t.id, el)}
                          type="button"
                          data-topic={t.id}
                          aria-pressed={on}
                          aria-label={`${sentence(t.name)}: ${STANDING[t.standing].label.toLowerCase()}${own.length ? `, ${plural(own.length, 'idea')} found` : ''}${place ? `, number ${place} to work on` : ''}`}
                          onClick={() => onChoose(t.id)}
                          onMouseEnter={() => setHovered(t.id)}
                          onMouseLeave={() => setHovered(null)}
                          onFocus={() => setHovered(t.id)}
                          onBlur={() => setHovered(null)}
                          className={cn(
                            'map-topic group relative inline-flex items-center gap-2 rounded-[11px] border px-2.5 py-1.5 text-left text-[13px] transition-all duration-150',
                            on
                              ? 'border-accent bg-[rgb(var(--tint-violet))] font-semibold text-white ring-2 ring-accent/25 shadow-sm'
                              : isHot
                                ? 'border-[rgb(var(--edge-rose))] bg-[rgb(var(--tint-rose))] font-medium text-white ring-1 ring-[#F43F5E]/40'
                                : isIn
                                  ? 'border-[rgb(var(--edge-blue))] bg-[rgb(var(--tint-blue))] text-white'
                                  : isOut
                                    ? 'border-[rgb(var(--edge-emerald))] bg-[rgb(var(--tint-emerald))] text-white'
                                    : t.standing === 'weak'
                                      ? 'border-[rgb(var(--edge-amber))] bg-[rgb(var(--tint-amber))]/50 text-white hover:border-[rgb(var(--hue-amber))]'
                                      : t.standing === 'strong'
                                        ? 'border-[rgb(var(--edge-emerald))] bg-[rgb(var(--tint-emerald))]/40 text-white hover:border-[rgb(var(--hue-emerald))]'
                                        : 'border-border bg-primary/70 text-white hover:border-border-strong hover:bg-surface',
                            dimmed && 'opacity-45',
                          )}
                        >
                          <span className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded-full', STANDING_DOT[t.standing])} aria-hidden>
                            {t.standing === 'strong' && <Check size={10} strokeWidth={3} />}
                            {t.standing === 'weak' && <AlertTriangle size={9} strokeWidth={2.6} />}
                            {t.standing === 'building' && <Sparkles size={9} strokeWidth={2.4} />}
                            {t.standing === 'early' && <Clock size={9} strokeWidth={2.4} />}
                          </span>

                          <span className="leading-snug">{shortName(t)}</span>

                          {t.safety && (
                            <ShieldAlert size={13} className="shrink-0 text-[rgb(var(--hue-rose))]" aria-label="Safety topic" />
                          )}

                          {own.length > 0 && (
                            <span className="flex items-center gap-0.5 pl-0.5" aria-hidden="true">
                              {own.slice(0, 5).map((i) => (
                                <span
                                  key={i.id}
                                  title={`${sentence(i.name)}: ${IDEA[i.state].label.toLowerCase()}`}
                                  className={cn('h-1.5 w-1.5 rounded-full', IDEA_DOT[i.state])}
                                />
                              ))}
                              {own.length > 5 && <span className="tnum text-[10px] text-calm-faint">+{own.length - 5}</span>}
                            </span>
                          )}

                          {place && (
                            <span
                              className="ml-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-on"
                              aria-hidden="true"
                            >
                              {place}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Tiny contextual hint right when inspecting a topic */}
                  {active && (related.incoming.size > 0 || related.outgoing.size > 0) && list.some((t) => t.id === active) && (
                    <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-border pt-2.5 text-[11px] text-calm">
                      {related.incoming.size > 0 && (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-[#3B82F6]" />
                          Builds on {plural(related.incoming.size, 'topic')}
                        </span>
                      )}
                      {related.outgoing.size > 0 && (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                          Helps with {plural(related.outgoing.size, 'topic')}
                        </span>
                      )}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        ) : (
          /* Clean card grid view */
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {visibleAreas.flatMap((a) =>
              (topicsByArea.get(a) ?? []).map((t) => {
                const meta = ROUND_META[a];
                const own = ideasOf.get(t.id) ?? [];
                const solid = own.filter((i) => i.state === 'solid').length;
                const shaky = own.filter((i) => i.state === 'shaky').length;
                const gap = own.filter((i) => i.state === 'gap').length;
                const place = focusOrder.get(t.id);
                const on = t.id === chosen;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => onChoose(t.id)}
                    className={cn(
                      'flex flex-col rounded-[14px] border bg-surface p-3.5 text-left shadow-[var(--lift)] transition-all hover:border-border-strong',
                      on ? 'border-accent ring-2 ring-accent/20' : 'border-border',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <IconTile icon={t.safety ? ShieldAlert : meta.icon} tone={t.safety ? 'rose' : meta.tone} size="sm" />
                      <div className="flex items-center gap-1.5">
                        {place && <span className="inline-flex h-5 items-center rounded-full bg-accent px-2 text-[11px] font-bold text-accent-on">#{place}</span>}
                        <StandingPill standing={t.standing} short />
                      </div>
                    </div>
                    <h3 className="mt-2.5 text-[14px] font-semibold leading-snug text-white">{shortName(t)}</h3>
                    <p className="mt-0.5 text-[12px] text-calm">{meta.short}{t.attempts > 0 ? ` · ${plural(t.attempts, 'answer')}` : ''}</p>
                    <div className="mt-3 pt-2.5 border-t border-border flex items-center justify-between gap-2">
                      {own.length > 0 ? (
                        <div className="flex items-center gap-2 text-[11px] font-medium">
                          {solid > 0 && <span className="text-[rgb(var(--hue-emerald))]">{solid} solid</span>}
                          {shaky > 0 && <span className="text-[rgb(var(--hue-amber))]">{shaky} shaky</span>}
                          {gap > 0 && <span className="text-[rgb(var(--hue-rose))]">{gap} missing</span>}
                        </div>
                      ) : (
                        <span className="text-[11px] text-calm-faint">No ideas mapped yet</span>
                      )}
                      {own.length > 0 && (
                        <span className="flex gap-1" aria-hidden>
                          {own.slice(0, 6).map((i) => <span key={i.id} className={cn('h-2 w-2 rounded-full', IDEA_DOT[i.state])} />)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              }),
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Crisp pill legend under the map. */
export const MapKey = () => (
  <ul className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-calm" aria-label="What the map shows">
    <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />Strong</li>
    <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#3B82F6]" />Getting there</li>
    <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />Needs work</li>
    <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[rgb(var(--hue-slate))]" />Too early</li>
    <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border border-border-strong bg-surface" />Not tried</li>
    <li className="flex items-center gap-1.5"><span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-accent text-[9px] font-bold text-accent-on">1</span>Route</li>
    <li className="flex items-center gap-1.5">
      <span className="flex items-center gap-0.5"><span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" /><span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" /><span className="h-1.5 w-1.5 rounded-full bg-[#F43F5E]" /></span>
      Ideas (solid, shaky, missing)
    </li>
    <li className="text-calm-faint">Hover or select any topic to see its links</li>
  </ul>
);
