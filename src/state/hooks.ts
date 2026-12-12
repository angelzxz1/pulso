import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { isTabletViewport } from '../logic/layout';
import { keepAwake } from './platform';

/** Redibuja cada `ms` (el reloj se calcula con timestamps, esto solo refresca). */
export function useNow(ms = 250): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    const onVis = () => setNow(Date.now());
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [ms]);
  return now;
}

function subscribeResize(cb: () => void) {
  window.addEventListener('resize', cb);
  return () => window.removeEventListener('resize', cb);
}

export function useIsTablet(): boolean {
  return useSyncExternalStore(subscribeResize, () => isTabletViewport(window.innerWidth, window.innerHeight));
}

export function useKeepAwake(): void {
  useEffect(() => {
    keepAwake(true);
    return () => {
      keepAwake(false);
    };
  }, []);
}

export function useReducedMotion(): boolean {
  const q = '(prefers-reduced-motion: reduce)';
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(q);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => matchMedia(q).matches,
  );
}

export const LIFE_DELTA_MS = 2000;

/**
 * Cuánto cambió la vida en la racha actual de toques (como Lifetap): se acumula mientras
 * sigan los cambios y se oculta `LIFE_DELTA_MS` después del último. `value` se conserva al
 * ocultarse para que el número no cambie mientras se desvanece.
 */
export function useLifeDelta(life: number): { value: number; visible: boolean } {
  const [state, setState] = useState({ value: 0, visible: false });
  const prev = useRef(life);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const d = life - prev.current;
    prev.current = life;
    if (d === 0) return;
    setState((st) => ({ value: (st.visible ? st.value : 0) + d, visible: true }));
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState((st) => ({ ...st, visible: false })), LIFE_DELTA_MS);
  }, [life]);
  useEffect(() => () => clearTimeout(timer.current), []);

  return state;
}
