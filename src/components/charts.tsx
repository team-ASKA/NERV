/**
 * Two small charts in the page's one signal colour. Both can be read with a
 * mouse, a finger or the arrow keys, and both can be opened as a table.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { cn } from '../lib/cn';
import { tableHead, textLink } from './parts';

export interface Point {
  key: string;
  /** First in the read-out, and under the axis unless there is something shorter for that. */
  label: string;
  short?: string;
  value: number;
  /** More about this point, for the read-out and the table. */
  note?: string;
  /** Drawn larger, because it means something different. */
  marked?: boolean;
}

interface ChartProps {
  points: Point[];
  /** What is plotted, for screen readers and the table's heading. */
  name: string;
  format?: (v: number) => string;
  /** What the points stand for, above their column in the table. */
  first?: string;
  /** Words for some values on the scale, where numbers would mean nothing. */
  scale?: Record<number, string>;
  /** The top of the scale. Left out, it fits the data. */
  max?: number;
  height?: number;
  className?: string;
}

const LEFT = 46;
const BOTTOM = 26;
const TOP = 14;
/** Room for one date under the axis, and between two of them. */
const DATE = 76;

function useWidth(): [React.RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const seen = new ResizeObserver(([e]) => setWidth(Math.floor(e!.contentRect.width)));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  return [ref, width];
}

/** 0, and two or three round numbers up to the largest value. */
function scale(max: number): number[] {
  if (max <= 0) return [0, 1];
  const rough = max / 3;
  const ten = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((k) => k * ten).find((s) => s >= rough)!;
  const whole = Math.max(1, step);
  return Array.from({ length: Math.ceil(max / whole) + 1 }, (_, i) => i * whole);
}

function Frame({ points, name, format = String, first = 'Date', scale: words, max, height = 190, className, draw, x, right = 8 }: ChartProps & {
  /** Kept free beside the plot. */
  right?: number;
  /** Where a point sits, for a plot this wide. */
  x: (i: number, plot: number) => number;
  draw: (o: { x: (i: number) => number; y: (v: number) => number; base: number; at: number | null; plot: number }) => ReactNode;
}) {
  const [box, width] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const ticks = max === undefined ? scale(Math.max(...points.map((p) => p.value), 0)) : [0, max / 2, max];
  const top = ticks[ticks.length - 1]!;
  const plot = Math.max(0, width - LEFT - right);
  const base = height - BOTTOM;
  const xOf = (i: number) => LEFT + x(i, plot);
  const yOf = (v: number) => base - (Math.min(v, top) / top) * (base - TOP);
  const nearest = (clientX: number) => {
    const from = box.current!.getBoundingClientRect().left;
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(xOf(i) + from - clientX) < Math.abs(xOf(best) + from - clientX)) best = i;
    return best;
  };
  const move = (e: PointerEvent) => setAt(nearest(e.clientX));
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -1e6, End: 1e6 }[e.key];
    if (e.key === 'Escape') return setAt(null);
    if (step === undefined) return;
    e.preventDefault();
    setAt((i) => Math.max(0, Math.min(points.length - 1, (i ?? points.length - 1) + (i === null && Math.abs(step) === 1 ? 0 : step))));
  };
  const p = at === null ? null : points[at];
  // As many dates as fit, always with the last. Several interviews on one day share its date.
  const last = points.length - 1;
  const room = points[0]?.short ? 28 : DATE;
  const every = Math.max(1, Math.ceil(points.length / Math.max(1, Math.floor(plot / room))));
  const named = points.flatMap((q, i) => (i === last || (i % every === 0 && xOf(last) - xOf(i) >= room && q.label !== points[last]!.label && q.label !== points[i - every]?.label) ? [i] : []));
  return (
    <figure className={className}>
      <div
        ref={box}
        className="relative touch-pan-y rounded-lg"
        style={{ height }}
        tabIndex={0}
        role="group"
        aria-label={`${name}. Use the left and right arrow keys to read each point.`}
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={key}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true" className="block overflow-visible">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={LEFT} x2={LEFT + plot} y1={yOf(t)} y2={yOf(t)} className="stroke-white/10" />
                <text x={LEFT - 10} y={yOf(t) + 4} textAnchor="end" className="tnum fill-calm text-[12px]">{words ? words[t] : format(t)}</text>
              </g>
            ))}
            {named.map((i) => <text key={i} x={xOf(i)} y={height - 6} textAnchor={!last ? 'middle' : i === last ? 'end' : i === 0 ? 'start' : 'middle'} className="fill-calm text-[12px]">{points[i]!.short ?? points[i]!.label}</text>)}
            {draw({ x: xOf, y: yOf, base, at, plot })}
          </svg>
        )}
        {p && (
          <div
            className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg border border-border-strong bg-surface-overlay px-3 py-2 text-[13px]"
            style={{ left: Math.max(60, Math.min(width - 60, xOf(at!))), top: Math.max(0, yOf(p.value) - 14), transform: `translate(-50%, ${yOf(p.value) > 80 ? '-100%' : '28px'})` }}
          >
            <span className="tnum block text-[15px] font-semibold text-white">{format(p.value)}</span>
            <span className="block text-calm">{p.label}{p.note && `, ${p.note}`}</span>
          </div>
        )}
        <span className="sr-only" aria-live="polite">{p ? `${p.label}: ${format(p.value)}${p.note ? `, ${p.note}` : ''}` : ''}</span>
      </div>
      <details className="mt-2">
        <summary className={cn(textLink, 'w-fit cursor-pointer list-none !text-[13px] !font-normal text-calm hover:text-white')}>Show as a table</summary>
        <div className="relative mt-2 max-h-64 overflow-auto">
          <table className="w-full text-[14px]">
            <thead><tr className={tableHead}><th className="py-1.5 pr-4 font-normal">{first}</th><th className="py-1.5 pr-4 font-normal">{name}</th><th className="py-1.5 font-normal">Notes</th></tr></thead>
            <tbody>{points.map((q) => <tr key={q.key} className="border-b border-white/5"><td className="py-1.5 pr-4">{q.label}</td><td className="tnum py-1.5 pr-4">{format(q.value)}</td><td className="py-1.5 text-calm">{q.note}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** One value over time. */
export function LineChart(props: ChartProps) {
  const { points, format = String, scale: words } = props;
  return (
    <Frame
      {...props}
      right={words ? 12 : 48}
      x={(i, plot) => (points.length === 1 ? plot / 2 : 8 + (i / (points.length - 1)) * (plot - 8))}
      draw={({ x, y, base, at }) => {
        const last = points.length - 1;
        const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
        return (
          <>
            {at !== null && <line x1={x(at)} x2={x(at)} y1={TOP} y2={base} className="stroke-white/35" />}
            <path d={path} fill="none" className="stroke-accent" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {points.map((p, i) => (points.length <= 24 || p.marked || i === at || i === last) && (
              <circle key={p.key} cx={x(i)} cy={y(p.value)} r={i === at || p.marked ? 6 : 4} className={p.marked ? 'fill-primary stroke-accent' : 'fill-accent stroke-primary'} strokeWidth={2} />
            ))}
            {/* Beside the last point, where the line never goes. Above it when it is the only one. */}
            {at === null && !words && <text x={x(last) + (last ? 11 : 0)} y={y(points[last]!.value) + (last ? 4.5 : -12)} textAnchor={last ? 'start' : 'middle'} className="tnum fill-white text-[13px] font-semibold">{format(points[last]!.value)}</text>}
          </>
        );
      }}
    />
  );
}

/** One amount for each day. */
export function BarChart(props: ChartProps) {
  const { points } = props;
  return (
    <Frame
      {...props}
      x={(i, plot) => ((i + 0.5) / points.length) * plot}
      draw={({ x, y, base, at, plot }) => {
        const w = Math.min(24, Math.max(2, plot / points.length - 2));
        return points.map((p, i) => {
          const h = base - y(p.value);
          if (h <= 0) return null;
          const r = Math.min(4, w / 2, h);
          const l = x(i) - w / 2;
          return <path key={p.key} d={`M${l},${base}V${base - h + r}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}V${base}Z`} className={i === at ? 'fill-accent' : 'fill-accent/75'} />;
        });
      }}
    />
  );
}
