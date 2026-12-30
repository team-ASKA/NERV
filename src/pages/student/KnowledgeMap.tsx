/**
 * What a student knows, as a picture: they stand in the middle, the topics around
 * them, and the lines are what builds on what. Everything in it is also in the
 * list and the panel beside it, so nobody needs the picture.
 */
import { useMemo, useRef, type KeyboardEvent } from 'react';
import type { KnowledgeView } from '../../../shared/views';
import { AREAS, type Area } from '../../../shared/rounds';
import { ROUND, STANDING, plural, sentence } from '../../components/parts';
import { cn } from '../../lib/cn';

type Topic = KnowledgeView['topics'][number];

const R = { hub: 82, topic: 188, label: 205 };
/** Longer than this does not fit around the ring. */
const SHORT: Record<string, string> = {
  'forces, moments and stability': 'forces and stability', 'speed, distance and simple calculation': 'speed and distance', 'electrical machines and supply': 'electrical supply',
  'motors, generators and transformers': 'motors, generators', 'direction, angles and the globe': 'direction and globe', 'corrosion and everyday chemistry': 'corrosion, chemistry',
  'laws of motion and gravity': 'motion and gravity', 'spoken English and clear explanation': 'clear speaking', 'departments and ranks on board': 'departments, ranks',
  'merchant navy and Indian Navy': 'merchant, Indian Navy', 'enclosed space safety': 'enclosed spaces', 'an unsafe instruction from a senior': 'an unsafe order', 'watchkeeping and fatigue': 'watchkeeping',
  'seas, straits and canals': 'seas and canals', 'the coast and ports of India': 'ports of India', 'school, marks and subjects': 'school and marks', 'strengths and weaknesses': 'strong, weak points', 'why the merchant navy': 'why the sea', 'the chosen department': 'chosen department',
  'months away from home': 'months away', 'discipline and authority': 'discipline', 'teamwork with different people': 'teamwork', 'health, fitness and habits': 'fitness and habits',
  'knowledge of the company': 'the company', 'plan if not selected': 'if not selected', 'long-term commitment': 'long-term plans', 'pumps and refrigeration': 'pumps, refrigeration',
};
const FILL: Record<Topic['standing'], string> = { strong: '#22C55E', building: '#F5F5F6', weak: '#F59E0B', early: '#8A8D98', unseen: '#121218' };

const at = (angle: number, r: number) => ({ x: Math.cos(angle) * r, y: Math.sin(angle) * r });

export function KnowledgeMap({ data, chosen, focus, compact, initials, onChoose }: { data: KnowledgeView; chosen: string | null; focus: ReadonlySet<string>; compact: boolean; initials: string; onChoose: (id: string) => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const { nodes, hubs } = useMemo(() => {
    const groups = AREAS.map((a) => ({ a, own: data.topics.filter((t) => t.round === a) })).filter((g) => g.own.length);
    // A gap of two places between the areas.
    const step = (Math.PI * 2) / (data.topics.length + groups.length * 2);
    let i = 0;
    const nodes = new Map<string, { t: Topic; angle: number; x: number; y: number }>();
    const hubs: Array<{ a: Area; x: number; y: number }> = [];
    for (const g of groups) {
      const from = i;
      for (const t of g.own) {
        const angle = -Math.PI / 2 + (i + 1) * step;
        nodes.set(t.id, { t, angle, ...at(angle, R.topic) });
        i += 1;
      }
      hubs.push({ a: g.a, ...at(-Math.PI / 2 + ((from + i + 1) / 2) * step, R.hub) });
      i += 2;
    }
    return { nodes, hubs };
  }, [data.topics]);
  const near = useMemo(() => new Set(data.links.filter(([a, b]) => a === chosen || b === chosen).flat()), [data.links, chosen]);
  const order = [...nodes.keys()];
  const ideas = (id: string) => data.ideas.filter((x) => x.topicId === id);

  const keys = (e: KeyboardEvent, id: string) => {
    const move = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (move) {
      const next = order[(order.indexOf(id) + move + order.length) % order.length]!;
      onChoose(next);
      svg.current?.querySelector<SVGGElement>(`[data-topic="${CSS.escape(next)}"]`)?.focus();
    } else if (e.key !== 'Enter' && e.key !== ' ') return;
    else onChoose(id);
    e.preventDefault();
  };

  const half = compact ? 206 : 362;
  const tab = chosen && nodes.has(chosen) ? chosen : order[0];
  return (
    <svg ref={svg} viewBox={`${-half} ${-half} ${half * 2} ${half * 2}`} className="mx-auto block w-full max-w-[720px] select-none" role="group" aria-label="Map of your topics. Use the arrow keys to go from one to the next.">
      <g fill="none" aria-hidden="true">
        {hubs.map((h) => <line key={h.a} x1={0} y1={0} x2={h.x} y2={h.y} stroke="rgba(255,255,255,0.22)" />)}
        {[...nodes.values()].map(({ t, x, y }) => {
          const h = hubs.find((k) => k.a === t.round)!;
          return <path key={t.id} d={`M${h.x} ${h.y}Q${(h.x + x) / 2.6} ${(h.y + y) / 2.6} ${x} ${y}`} stroke={t.id === chosen ? 'rgba(255,255,255,0.75)' : `rgba(255,255,255,${t.standing === 'unseen' ? 0.06 : 0.14})`} />;
        })}
        {data.links.map(([a, b]) => {
          const p = nodes.get(a)!;
          const q = nodes.get(b)!;
          const lit = a === chosen || b === chosen;
          return <path key={`${a}>${b}`} d={`M${p.x} ${p.y}Q${(p.x + q.x) * 0.3} ${(p.y + q.y) * 0.3} ${q.x} ${q.y}`} stroke={lit ? '#FFFFFF' : 'rgba(255,255,255,0.10)'} strokeWidth={lit ? 1.6 : 1} strokeDasharray={lit ? undefined : '2 5'} />;
        })}
      </g>
      <g aria-hidden="true">
        <circle r={26} fill="#1D1D23" stroke="rgba(255,255,255,0.55)" />
        <text textAnchor="middle" dy="0.35em" fill="#fff" fontSize={15} fontWeight={700}>{initials}</text>
        {hubs.map((h) => (
          <g key={h.a} transform={`translate(${h.x} ${h.y})`}>
            <circle r={7} fill="#1D1D23" stroke="rgba(255,255,255,0.55)" />
            <text textAnchor="middle" y={h.y > 0 ? 23 : -14} fill="#F5F5F6" fontSize={13} fontWeight={600} stroke="#121218" strokeWidth={4} paintOrder="stroke">{ROUND[h.a]}</text>
          </g>
        ))}
      </g>
      {[...nodes.values()].map(({ t, angle, x, y }) => {
        const left = Math.cos(angle) < 0;
        const own = ideas(t.id);
        const on = t.id === chosen;
        const bright = on || near.has(t.id) || focus.has(t.id);
        const r = 5.5 + Math.min(4.5, t.attempts * 0.6);
        return (
          <g
            key={t.id}
            data-topic={t.id}
            role="button"
            tabIndex={t.id === tab ? 0 : -1}
            aria-pressed={on}
            aria-label={`${sentence(t.name)}: ${STANDING[t.standing].label.toLowerCase()}${own.length ? `, ${plural(own.length, 'idea')} found` : ''}${focus.has(t.id) ? ', worked on next' : ''}`}
            onClick={() => onChoose(t.id)}
            onKeyDown={(e) => keys(e, t.id)}
            className="map-topic cursor-pointer outline-none"
          >
            <circle cx={x} cy={y} r={15} fill="transparent" className="map-ring" />
            {focus.has(t.id) && <circle cx={x} cy={y} r={r + 5} fill="none" stroke="#fff" strokeWidth={1.4} strokeDasharray="3 3" />}
            {on && <circle cx={x} cy={y} r={r + 5} fill="none" stroke="#fff" strokeWidth={2} />}
            <circle cx={x} cy={y} r={r} fill={FILL[t.standing]} stroke={t.standing === 'unseen' ? 'rgba(255,255,255,0.45)' : 'none'} strokeWidth={1.3} />
            {!compact && (
              <text
                transform={`translate(${at(angle, R.label).x} ${at(angle, R.label).y}) rotate(${(angle * 180) / Math.PI + (left ? 180 : 0)})`}
                textAnchor={left ? 'end' : 'start'}
                dy="0.35em"
                fontSize={14.5}
                className={cn(bright ? 'fill-white font-semibold' : t.standing === 'unseen' ? 'fill-calm-faint' : 'fill-calm')}
              >
                {sentence(SHORT[t.name] ?? t.name)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** What the colours say, in words. */
export const MapKey = () => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-calm" aria-label="What the dots mean">
    {(['strong', 'building', 'weak', 'early', 'unseen'] as const).map((s) => (
      <li key={s} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: FILL[s], boxShadow: s === 'unseen' ? 'inset 0 0 0 1.3px rgba(255,255,255,.5)' : undefined }} aria-hidden />{STANDING[s].label}</li>
    ))}
    <li className="flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded-full border border-dashed border-white" aria-hidden />Work on this next</li>
  </ul>
);
