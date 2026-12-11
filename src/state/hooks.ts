import { useEffect, useState, useSyncExternalStore } from 'react';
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
