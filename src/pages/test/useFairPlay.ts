/** Unobtrusive CBT fair-play telemetry: counts tab switches, focus losses, and fullscreen exits during a timed test. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CbtFairPlay } from '../../../shared/views';

export function useFairPlay(active: boolean) {
  const [counts, setCounts] = useState<CbtFairPlay>({ tabSwitches: 0, focusLosses: 0, fullscreenExits: 0 });
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(typeof document !== 'undefined' && document.fullscreenElement));
  const ref = useRef<CbtFairPlay>(counts);
  ref.current = counts;
  const wasFs = useRef(false);

  useEffect(() => {
    if (!active) return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setCounts((c) => {
          const next = { ...c, tabSwitches: c.tabSwitches + 1 };
          ref.current = next;
          return next;
        });
      }
    };
    const onBlur = () => {
      if (document.visibilityState === 'visible') {
        setCounts((c) => {
          const next = { ...c, focusLosses: c.focusLosses + 1 };
          ref.current = next;
          return next;
        });
      }
    };
    const onFs = () => {
      const nowFs = Boolean(document.fullscreenElement);
      setIsFullscreen(nowFs);
      if (wasFs.current && !nowFs) {
        setCounts((c) => {
          const next = { ...c, fullscreenExits: c.fullscreenExits + 1 };
          ref.current = next;
          return next;
        });
      }
      wasFs.current = nowFs;
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('fullscreenchange', onFs);
    };
  }, [active]);

  const toggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    } else {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }, []);

  return { counts, ref, isFullscreen, toggleFullscreen };
}
