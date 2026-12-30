/**
 * What a student knows, as a chart: three islands of topics, the ideas found in
 * their answers as small lights around each, and a route through what to work on
 * next. Drag it, zoom it, or go through it with the arrow keys. Everything in it
 * is also in the panel and the list beside it, so nobody needs the picture.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Maximize, Minus, Plus } from 'lucide-react';
import type { Idea, KnowledgeView } from '../../../shared/views';
import { AREAS } from '../../../shared/rounds';
import { IDEA, ROUND, STANDING, plural, sentence } from '../../components/parts';
import { cn } from '../../lib/cn';
import { around, layOut, names } from './mapLayout';

type Topic = KnowledgeView['topics'][number];

/** Longer than this does not fit beside a dot. */
const SHORT: Record<string, string> = {
  'forces, moments and stability': 'forces and stability', 'speed, distance and simple calculation': 'speed and distance', 'electrical machines and supply': 'electrical supply',
  'motors, generators and transformers': 'motors, generators', 'direction, angles and the globe': 'direction and globe', 'corrosion and everyday chemistry': 'corrosion, chemistry',
  'laws of motion and gravity': 'motion and gravity', 'spoken English and clear explanation': 'clear speaking', 'departments and ranks on board': 'departments, ranks',
  'merchant navy and Indian Navy': 'merchant, Indian Navy', 'enclosed space safety': 'enclosed spaces', 'an unsafe instruction from a senior': 'an unsafe order', 'watchkeeping and fatigue': 'watchkeeping',
  'seas, straits and canals': 'seas and canals', 'the coast and ports of India': 'ports of India', 'school, marks and subjects': 'school and marks', 'strengths and weaknesses': 'strong, weak points', 'why the merchant navy': 'why the sea', 'the chosen department': 'chosen department',
  'months away from home': 'months away', 'discipline and authority': 'discipline', 'teamwork with different people': 'teamwork', 'health, fitness and habits': 'fitness and habits',
  'knowledge of the company': 'the company', 'plan if not selected': 'if not selected', 'long-term commitment': 'long-term plans', 'pumps and refrigeration': 'pumps, refrigeration',
};
const label = (t: Topic) => sentence(SHORT[t.name] ?? t.name);
const FILL: Record<Topic['standing'], string> = { strong: 'fill-success', building: 'fill-[rgb(var(--sea-mid))]', weak: 'fill-warning', early: 'fill-calm-faint', unseen: 'fill-[rgb(var(--sea))]' };
const LIGHT: Record<Idea['state'], string> = { solid: 'fill-success', shaky: 'fill-warning', gap: 'fill-[rgb(var(--sea))] stroke-danger' };
/** The first to be named come first. */
const RANK: Record<Topic['standing'], number> = { weak: 0, building: 2, early: 3, strong: 1, unseen: 4 };
const size = (t: Topic) => (t.standing === 'unseen' ? 5 : 7 + Math.min(4, t.attempts * 0.35));

/** Water beside the outermost topics. */
const EDGE = 56;
/** Pixels at the top that belong to the choice of topics. */
const HEAD = 46;

interface View {
  k: number;
  x: number;
  y: number;
}
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface MapProps {
  data: KnowledgeView;
  chosen: string | null;
  /** The idea that is worked on right now. */
  idea?: string | null;
  /** Ideas that one misunderstanding joins, while they are shown. */
  joined: readonly string[];
  onChoose: (topicId: string) => void;
  className?: string;
}

export function KnowledgeMap({ data, chosen, idea, joined, onChoose, className }: MapProps) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<View | null>(null);
  const now = useRef<View | null>(null);
  now.current = view;
  const flight = useRef(0);

  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setRoom((r) => (r && r.w === el.clientWidth && r.h === el.clientHeight ? r : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const upright = room ? room.w / room.h < 1.05 || room.w < 640 : false;
  // Not on every change of the marks: the places depend on the topics alone.
  const key = data.topics.map((t) => t.id).join();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const spots = useMemo(() => layOut(data.topics, data.links, upright ? 0.9 : 1.3), [key, upright]);

  const fit = useMemo<View | null>(() => {
    if (!room?.w || !room.h || !spots.size) return null;
    const all = [...spots.values()];
    const [l, r, t, b] = [Math.min(...all.map((p) => p.x)) - EDGE, Math.max(...all.map((p) => p.x)) + EDGE, Math.min(...all.map((p) => p.y)) - 74, Math.max(...all.map((p) => p.y)) + 44];
    const head = upright ? HEAD : 0;
    const k = Math.min(room.w / (r - l), (room.h - head) / (b - t));
    return { k, x: room.w / 2 - ((l + r) / 2) * k, y: (room.h + head) / 2 - ((t + b) / 2) * k };
  }, [room, spots, upright]);

  const fly = useCallback((to: View) => {
    cancelAnimationFrame(flight.current);
    const from = now.current;
    if (!from || still()) return setView(to);
    const began = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - began) / 520);
      const e = 1 - (1 - p) ** 3;
      setView({ k: from.k + (to.k - from.k) * e, x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e });
      if (p < 1) flight.current = requestAnimationFrame(step);
    };
    flight.current = requestAnimationFrame(step);
  }, []);
  useEffect(() => () => cancelAnimationFrame(flight.current), []);

  // Comes to what was chosen. With nothing chosen the whole chart is in view.
  const wasRoom = useRef(room);
  useEffect(() => {
    if (!fit || !room) return;
    const at = chosen ? spots.get(chosen) : undefined;
    const k = Math.max(fit.k * (upright ? 2.1 : 1.55), 0.95);
    const to = at ? { k, x: room.w / 2 - at.x * k, y: room.h / 2 - at.y * k } : fit;
    if (!now.current || wasRoom.current !== room) setView(to);
    else fly(to);
    wasRoom.current = room;
  }, [chosen, fit, fly, room, spots, upright]);

  const held = useCallback((v: View): View => {
    const k = Math.min(3.2, Math.max(fit?.k ?? 0.3, v.k));
    return { ...v, k };
  }, [fit]);
  const zoom = useCallback((by: number, cx?: number, cy?: number) => {
    const v = now.current;
    if (!v || !room) return;
    const { k } = held({ ...v, k: v.k * by });
    const [x, y] = [cx ?? room.w / 2, cy ?? room.h / 2];
    const to = { k, x: x - ((x - v.x) * k) / v.k, y: y - ((y - v.y) * k) / v.k };
    if (cx === undefined) fly(to);
    else setView(to);
  }, [fly, held, room]);

  // The wheel alone still scrolls the page. With Ctrl, or a pinch on a touchpad, it zooms.
  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      cancelAnimationFrame(flight.current);
      zoom(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [zoom]);

  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(0);
  const down = (e: PointerEvent) => {
    if (!fingers.current.size) dragged.current = 0;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: PointerEvent) => {
    const was = fingers.current.get(e.pointerId);
    const v = now.current;
    if (!was || !v) return;
    const dx = e.clientX - was.x;
    const dy = e.clientY - was.y;
    dragged.current += Math.abs(dx) + Math.abs(dy);
    // Below this it is a tap with a shaking hand.
    if (dragged.current < 7) return;
    cancelAnimationFrame(flight.current);
    if (!box.current!.hasPointerCapture(e.pointerId)) box.current!.setPointerCapture(e.pointerId);
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!other) return setView({ ...v, x: v.x + dx, y: v.y + dy });
    const r = box.current!.getBoundingClientRect();
    zoom(Math.hypot(e.clientX - other.x, e.clientY - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y)), (e.clientX + other.x) / 2 - r.left, (e.clientY + other.y) / 2 - r.top);
  };
  const up = (e: PointerEvent) => fingers.current.delete(e.pointerId);

  const choose = useCallback((id: string) => {
    if (dragged.current < 7) onChoose(id);
  }, [onChoose]);
  const near = fit && view ? view.k > fit.k * 1.05 : false;
  // Names keep their size on the screen, so where they fit depends on the zoom alone, in small steps.
  const k = view ? Math.round(view.k * 12) / 12 || 0.08 : 1;

  return (
    <div className={cn('map-sea relative overflow-hidden', className)}>
      <div
        ref={box}
        className={cn('absolute inset-0 cursor-grab active:cursor-grabbing', near ? 'touch-none' : 'touch-pan-y')}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}
      >
        {view && (
          <svg width="100%" height="100%" className="block select-none" role="group" aria-label="Map of your topics. Use the arrow keys to go from one to the next.">
            <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
              <Chart data={data} spots={spots} k={k} chosen={chosen} idea={idea ?? null} joined={joined} onChoose={choose} />
            </g>
          </svg>
        )}
      </div>
      <div className="absolute bottom-3 right-3 flex flex-col overflow-hidden rounded-[10px] border border-white/15 bg-surface">
        {([['Closer', Plus, () => zoom(1.5)], ['Further away', Minus, () => zoom(1 / 1.5)], ['Show the whole map', Maximize, () => fit && fly(fit)]] as const).map(([name, Icon, go]) => (
          <button key={name} type="button" onClick={go} aria-label={name} title={name} className="flex h-10 w-10 items-center justify-center border-t border-white/10 text-calm first:border-0 hover:bg-white/5 hover:text-white"><Icon size={17} aria-hidden /></button>
        ))}
      </div>
    </div>
  );
}

const Chart = memo(function Chart({ data, spots, k, chosen, idea, joined, onChoose }: { data: KnowledgeView; spots: ReturnType<typeof layOut>; k: number; chosen: string | null; idea: string | null; joined: readonly string[]; onChoose: (id: string) => void }) {
  const g = useRef<SVGGElement>(null);
  const focus = useMemo(() => new Map(data.mind?.focus.map((f, i) => [f.topicId, i + 1])), [data.mind]);
  const topics = useMemo(() => data.topics.filter((t) => spots.has(t.id)), [data.topics, spots]);
  const ideasOf = useMemo(() => {
    const m = new Map<string, Idea[]>();
    for (const i of data.ideas) m.set(i.topicId, [...(m.get(i.topicId) ?? []), i]);
    return m;
  }, [data.ideas]);
  const near = useMemo(() => new Set(data.links.filter(([a, b]) => a === chosen || b === chosen).flat()), [data.links, chosen]);
  /** One pixel of the screen, on the map. */
  const px = 1 / k;
  // A little smaller when far away, so that forty dots do not become one.
  const dot = px * Math.min(1, 0.62 + k * 0.4);
  const orbit = 21 * dot;

  const places = useMemo(() => {
    const at = new Map<string, { x: number; y: number }>();
    for (const [id, list] of ideasOf) {
      const spot = spots.get(id);
      if (spot) around(spot, list.length, orbit).forEach((p, i) => at.set(list[i]!.id, p));
    }
    return at;
  }, [ideasOf, spots, orbit]);
  const areas = useMemo(() => AREAS.flatMap((a) => {
    const own = topics.filter((t) => t.round === a).map((t) => spots.get(t.id)!);
    return own.length ? [{ a, x: own.reduce((s, p) => s + p.x, 0) / own.length, y: Math.min(...own.map((p) => p.y)) - 34 - 6 * px, size: Math.min(24, 15 * px) }] : [];
  }), [topics, spots, px]);
  const named = useMemo(() => {
    const xs = topics.map((t) => spots.get(t.id)!.x * k);
    const edge = [Math.min(...xs) - EDGE * k, Math.max(...xs) + EDGE * k] as const;
    const taken = areas.map((a) => { const w = ROUND[a.a].length * a.size * k * 0.32; return { l: a.x * k - w, r: a.x * k + w, t: (a.y - a.size) * k, b: a.y * k + 4 }; });
    const rank = (t: Topic) => (t.id === chosen ? -9 : focus.has(t.id) ? -8 + focus.get(t.id)! : near.has(t.id) ? -2 : RANK[t.standing]);
    return names([...topics].sort((a, b) => rank(a) - rank(b)).map((t) => ({ ...spots.get(t.id)!, text: label(t), r: (size(t) + 3) * dot * k, top: (ideasOf.has(t.id) ? 26 : size(t) + 2) * dot * k, must: t.id === chosen || focus.has(t.id) })), k, 12.5, { edge, taken });
  }, [topics, spots, k, chosen, focus, near, ideasOf, dot, areas]);

  const order = topics.map((t) => t.id);
  const keys = (e: KeyboardEvent, id: string) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (by) {
      const next = order[(order.indexOf(id) + by + order.length) % order.length]!;
      onChoose(next);
      g.current?.querySelector<SVGGElement>(`[data-topic="${CSS.escape(next)}"]`)?.focus({ preventScroll: true });
    } else if (e.key !== 'Enter' && e.key !== ' ') return;
    else onChoose(id);
    e.preventDefault();
  };
  const tab = chosen && spots.has(chosen) ? chosen : (data.mind?.focus[0]?.topicId ?? order[0]);
  const bend = (a: { x: number; y: number }, b: { x: number; y: number }, by = 0.16) => `M${a.x} ${a.y}Q${(a.x + b.x) / 2 - (b.y - a.y) * by} ${(a.y + b.y) / 2 + (b.x - a.x) * by} ${b.x} ${b.y}`;
  const route = (data.mind?.focus ?? []).flatMap((f) => spots.get(f.topicId) ?? []);
  const knots = joined.flatMap((id) => places.get(id) ?? []);

  return (
    <g ref={g}>
      {/* The islands, with depth lines around them as on a sea chart. */}
      <g aria-hidden="true">
        {[104, 82, 60].map((r, n) => (
          <g key={r} className={['fill-[rgb(var(--shoal-1))]', 'fill-[rgb(var(--shoal-2))]', 'fill-[rgb(var(--land))]'][n]}>
            {topics.map((t) => <circle key={t.id} cx={spots.get(t.id)!.x} cy={spots.get(t.id)!.y} r={r} />)}
          </g>
        ))}
        {areas.map(({ a, x, y, size: s }) => <text key={a} x={x} y={y} textAnchor="middle" fontSize={s} className="fill-calm font-montserrat font-bold" opacity={chosen ? 0.55 : 1}>{ROUND[a]}</text>)}
      </g>

      <g fill="none" aria-hidden="true">
        {data.links.map(([a, b]) => {
          const p = spots.get(a);
          const q = spots.get(b);
          const lit = a === chosen || b === chosen;
          return p && q && <path key={`${a}>${b}`} d={bend(p, q)} className={lit ? 'map-flow stroke-accent' : 'stroke-white/10'} strokeWidth={(lit ? 2 : 1) * px} strokeDasharray={lit ? `${5 * px} ${4 * px}` : undefined} />;
        })}
        {!chosen && route.length > 1 && route.slice(1).map((p, i) => <path key={i} d={bend(route[i]!, p, 0.2)} className="map-flow stroke-accent" strokeWidth={2.4 * px} strokeDasharray={`${1 * px} ${6 * px}`} strokeLinecap="round" />)}
        {knots.length > 1 && knots.slice(1).map((p, i) => <path key={i} d={bend(knots[i]!, p, 0.12)} className="stroke-accent" strokeWidth={2 * px} />)}
      </g>

      {topics.map((t, n) => {
        const { x, y } = spots.get(t.id)!;
        const own = ideasOf.get(t.id) ?? [];
        const on = t.id === chosen;
        const place = focus.get(t.id);
        const r = size(t) * dot;
        const l = named.get(t.id);
        const dim = Boolean(chosen) && !on && !near.has(t.id);
        return (
          <g
            key={t.id}
            data-topic={t.id}
            role="button"
            tabIndex={t.id === tab ? 0 : -1}
            aria-pressed={on}
            aria-label={`${sentence(t.name)}: ${STANDING[t.standing].label.toLowerCase()}${own.length ? `, ${plural(own.length, 'idea')} found` : ''}${place ? `, number ${place} to work on` : ''}`}
            onClick={() => onChoose(t.id)}
            onKeyDown={(e) => keys(e, t.id)}
            className="map-topic cursor-pointer outline-none"
            style={{ animationDelay: `${n * 12}ms` }}
          >
            <circle cx={x} cy={y} r={Math.max(22 * px, r * 2)} fill="transparent" />
            <g opacity={dim ? 0.5 : 1}>
              <circle cx={x} cy={y} r={r + 5 * dot} strokeWidth={2.5 * px} className="map-ring fill-transparent" />
              {t.standing !== 'unseen' && t.standing !== 'early' && <circle cx={x} cy={y} r={r * 1.75} className={FILL[t.standing]} opacity={0.18} />}
              {own.map((i) => {
                const p = places.get(i.id)!;
                const hot = i.id === idea || joined.includes(i.id);
                return (
                  <g key={i.id}>
                    <line x1={x} y1={y} x2={p.x} y2={p.y} strokeWidth={px} className="stroke-white/20" />
                    {hot && <circle cx={p.x} cy={p.y} r={8 * dot} strokeWidth={2 * px} className="map-hot fill-none stroke-accent" />}
                    <circle cx={p.x} cy={p.y} r={(3 + i.strength * 2) * dot} strokeWidth={1.8 * px} className={cn('transition-colors duration-700', LIGHT[i.state])}><title>{`${sentence(i.name)}: ${IDEA[i.state].label.toLowerCase()}`}</title></circle>
                  </g>
                );
              })}
              <circle cx={x} cy={y} r={r} strokeWidth={(t.standing === 'unseen' ? 1.6 : 2) * px} className={cn(FILL[t.standing], 'transition-colors duration-700', t.standing === 'unseen' ? 'stroke-calm-faint' : 'stroke-[rgb(var(--land))]')} />
              {t.standing === 'strong' && <path d={`M${x - r * 0.42} ${y + r * 0.04}l${r * 0.3} ${r * 0.32}l${r * 0.55} ${-r * 0.66}`} fill="none" strokeWidth={1.8 * px} strokeLinecap="round" strokeLinejoin="round" className="stroke-[rgb(var(--land))]" />}
              {t.standing === 'weak' && <path d={`M${x} ${y - r * 0.45}v${r * 0.5}M${x} ${y + r * 0.44}v0.01`} fill="none" strokeWidth={1.9 * px} strokeLinecap="round" className="stroke-[rgb(var(--land))]" />}
              {on && <circle cx={x} cy={y} r={r + 5 * dot} strokeWidth={2.5 * px} className="fill-none stroke-accent" />}
              {place && !chosen && (
                <g transform={`translate(${x + r * 0.95} ${y - r * 0.95}) scale(${px})`} aria-hidden="true">
                  <circle r={9} className="fill-accent stroke-[rgb(var(--land))]" strokeWidth={1.5} />
                  <text textAnchor="middle" dy="0.35em" fontSize={11.5} className="fill-accent-on font-bold">{place}</text>
                </g>
              )}
            </g>
            {l && (
              <text
                transform={`translate(${x + l.dx * px} ${y + l.dy * px}) scale(${px})`} textAnchor={l.anchor} fontSize={12.5} strokeWidth={3.5} paintOrder="stroke"
                className={cn('stroke-[rgb(var(--land))]', on || place ? 'fill-white font-bold' : t.standing === 'unseen' || dim ? 'fill-calm-faint' : 'fill-white font-medium')}
              >
                {label(t)}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
});

/** What the colours say, in words. */
export const MapKey = () => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-calm" aria-label="What the map shows">
    {(['strong', 'building', 'weak', 'early', 'unseen'] as const).map((s) => (
      <li key={s} className="flex items-center gap-1.5"><svg width="12" height="12" aria-hidden><circle cx="6" cy="6" r="4.8" strokeWidth="1.5" className={cn(FILL[s], s === 'unseen' && 'stroke-calm-faint')} /></svg>{STANDING[s].label}</li>
    ))}
    <li className="flex items-center gap-1.5"><svg width="22" height="12" aria-hidden><circle cx="5" cy="6" r="3.2" className="fill-success" /><circle cx="15" cy="6" r="3" strokeWidth="1.6" className="fill-transparent stroke-danger" /></svg>Single ideas, solid or missing</li>
  </ul>
);
