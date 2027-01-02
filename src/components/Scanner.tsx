import { useEffect, useRef, useState } from 'react';
import { parseTarget, type Target } from '../logic/league';
import { Sheet, controls as c } from './Controls';
import s from './Scanner.module.css';

/** Lado mayor de la imagen que se analiza: más grande solo la hace más lenta. */
const SIDE = 800;
const EVERY_MS = 120;

const ERRORS = {
  denied: 'Pulso no tiene permiso para usar la cámara. Actívalo en los ajustes del teléfono o del navegador, o escribe el código.',
  none: 'No se pudo abrir la cámara. Escribe el código que está debajo del QR.',
};

/** Lee un QR de Pulso con la cámara. La imagen no se guarda ni sale del teléfono. */
export function Scanner({ onFound, onType, onClose }: { onFound: (t: Target) => void; onType: () => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const found = useRef(onFound);
  found.current = onFound;
  const [state, setState] = useState<'starting' | 'on' | keyof typeof ERRORS>('starting');
  const [other, setOther] = useState(false);

  useEffect(() => {
    let alive = true;
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    /** Abriendo, o a la espera del permiso. */
    let busy = false;
    const release = () => {
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
    };

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setState('none');
      busy = true;
      try {
        const [{ default: jsQR }, opened] = await Promise.all([
          import('jsqr'),
          navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } }).then((s) => (stream = s)),
        ]);
        const el = video.current;
        if (!alive || !el) return release();
        el.srcObject = opened;
        await el.play();
        if (!alive) return;
        setState('on');
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        const look = () => {
          if (!alive) return;
          const { videoWidth: w, videoHeight: h } = el;
          if (w && h) {
            const k = Math.min(1, SIDE / Math.max(w, h));
            canvas.width = Math.round(w * k);
            canvas.height = Math.round(h * k);
            ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
            if (code?.data) {
              const target = parseTarget(code.data);
              if (target) {
                release();
                return found.current(target);
              }
              setOther(true);
            }
          }
          timer = window.setTimeout(look, EVERY_MS);
        };
        look();
      } catch (e) {
        release();
        if (alive) setState((e as Error).name === 'NotAllowedError' ? 'denied' : 'none');
      } finally {
        busy = false;
      }
    };
    // Con la app en segundo plano la cámara se apaga; al volver se enciende.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return release();
      if (!stream && !busy) void start();
    };
    void start();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      release();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const failed = state === 'denied' || state === 'none';
  return (
    <Sheet title="Leer código QR" onClose={onClose}>
      {failed ? (
        <p className={s.help} role="alert">{ERRORS[state]}</p>
      ) : (
        <>
          <div className={s.frame}>
            <video ref={video} className={s.video} data-on={state === 'on' || undefined} muted playsInline aria-label="Cámara" />
            <span className={s.corners} aria-hidden="true" />
          </div>
          <p className={s.help} role="status">
            {state === 'starting' ? 'Abriendo la cámara…' : other ? 'Ese QR no es de Pulso. Busca el del torneo o la liga.' : 'Apunta al QR de un torneo o una liga.'}
          </p>
        </>
      )}
      <div className={c.row}>
        <button className={c.ghost} onClick={onClose}>Cancelar</button>
        <button className={failed ? c.primary : c.ghost} onClick={onType}>Escribir el código</button>
      </div>
    </Sheet>
  );
}
