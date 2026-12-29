/** The interviewer on video: one recording for speaking, one for listening. */
import { useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/cn';

const FADE_MS = 450;
const still = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const layer = 'absolute inset-0 h-full w-full object-cover transition-opacity ease-linear';

export function Interviewer({ speaking, className }: { speaking: boolean; className?: string }) {
  const a = useRef<HTMLVideoElement>(null);
  const b = useRef<HTMLVideoElement>(null);
  const idle = useRef<HTMLVideoElement>(null);
  /** The speaking recording is short. Two copies take turns, so its end is never seen. */
  const [turn, setTurn] = useState<'a' | 'b'>('a');
  const swapping = useRef(false);

  useEffect(() => {
    if (still()) return;
    const now = turn === 'a' ? a.current : b.current;
    if (speaking) void now?.play().catch(() => undefined);
    else void idle.current?.play().catch(() => undefined);
    // Whatever is hidden stops once it has faded: phones feel three videos at once.
    const t = setTimeout(() => {
      if (speaking) idle.current?.pause();
      else {
        a.current?.pause();
        b.current?.pause();
      }
    }, FADE_MS + 100);
    return () => clearTimeout(t);
  }, [speaking, turn]);

  const nearEnd = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const v = e.currentTarget;
    if (!speaking || swapping.current || !(v.duration > 0) || v.currentTime < v.duration - FADE_MS / 1000 - 0.05) return;
    const other = v === a.current ? b.current : a.current;
    if (!other) return;
    swapping.current = true;
    other.currentTime = 0;
    void other.play().then(
      () => {
        setTurn((t) => (t === 'a' ? 'b' : 'a'));
        setTimeout(() => {
          v.pause();
          swapping.current = false;
        }, FADE_MS + 50);
      },
      () => {
        swapping.current = false;
      },
    );
  };
  const speak = { src: '/avatarspeaks.mp4', muted: true, playsInline: true, preload: 'auto', onTimeUpdate: nearEnd, style: { transitionDuration: `${FADE_MS}ms` } } as const;
  return (
    <div className={cn('relative overflow-hidden bg-surface', className)} aria-hidden="true">
      <img src="/interviewer.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
      <video ref={idle} src="/userspeaks.mp4" muted loop playsInline preload="auto" className={layer} />
      <video ref={a} {...speak} className={cn(layer, speaking && turn === 'a' ? 'opacity-100' : 'opacity-0')} />
      <video ref={b} {...speak} className={cn(layer, speaking && turn === 'b' ? 'opacity-100' : 'opacity-0')} />
    </div>
  );
}
