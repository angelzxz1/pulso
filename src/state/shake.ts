import { useEffect, useRef } from 'react';
import { shakeDetector } from '../logic/shake';

type MotionEventClass = typeof DeviceMotionEvent & { requestPermission?: () => Promise<'granted' | 'denied' | 'prompt'> };
const Motion = typeof DeviceMotionEvent === 'undefined' ? null : (DeviceMotionEvent as MotionEventClass);

/** Teléfonos y tablets: hay sensor y pantalla táctil. */
export const canShake = () => !!Motion && matchMedia('(pointer: coarse)').matches;

/** iOS pide permiso, y solo desde un toque. Chrome puede contestar 'prompt', que no es un rechazo. */
export async function askMotion(): Promise<boolean> {
  if (!Motion?.requestPermission) return !!Motion;
  return (await Motion.requestPermission().catch(() => 'denied')) !== 'denied';
}

export function useShake(on: boolean, onShake: () => void): void {
  const cb = useRef(onShake);
  cb.current = onShake;
  useEffect(() => {
    if (!on || !Motion) return;
    const detect = shakeDetector();
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (a && detect(a.x ?? 0, a.y ?? 0, a.z ?? 0, performance.now())) cb.current();
    };
    // En iOS el permiso se vuelve a pedir en cada sesión, con el primer toque.
    const ask = () => void askMotion();
    window.addEventListener('devicemotion', onMotion);
    if (Motion.requestPermission) window.addEventListener('click', ask, { once: true });
    return () => {
      window.removeEventListener('devicemotion', onMotion);
      window.removeEventListener('click', ask);
    };
  }, [on]);
}
