import { useEffect, useRef, type ButtonHTMLAttributes } from 'react';

const HOLD_MS = 500;

/**
 * Un toque = paso de ±1. Mantener presionado: a los 500 ms aplica ±`holdStep` (10 por defecto)
 * y repite cada 500 ms.
 */
export function HoldButton({
  sign,
  onStep,
  holdStep = 10,
  ...rest
}: { sign: 1 | -1; onStep: (delta: number) => void; holdStep?: number } & Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'onClick'
>) {
  const timer = useRef<number | null>(null);
  const held = useRef(false);
  const active = useRef(false);
  const stepRef = useRef(onStep);
  stepRef.current = onStep;

  const stop = () => {
    if (timer.current != null) clearTimeout(timer.current);
    timer.current = null;
    active.current = false;
  };
  useEffect(() => stop, []);
  // Un botón deshabilitado a media pulsación (llegó al mínimo) ya no recibe pointerup.
  useEffect(() => {
    if (rest.disabled) stop();
  }, [rest.disabled]);

  const tick = () => {
    held.current = true;
    stepRef.current(sign * holdStep);
    timer.current = window.setTimeout(tick, HOLD_MS);
  };

  return (
    <button
      {...rest}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        held.current = false;
        active.current = true;
        timer.current = window.setTimeout(tick, HOLD_MS);
      }}
      onPointerUp={() => {
        if (active.current && !held.current) stepRef.current(sign);
        stop();
      }}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        // Teclado (Enter/Espacio) o lector de pantalla: detail === 0.
        if (e.detail === 0) stepRef.current(sign);
      }}
    />
  );
}
