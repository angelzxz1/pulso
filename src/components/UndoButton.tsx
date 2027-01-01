import { useEffect, useRef, useState } from 'react';
import { useApp } from '../state/store';
import { UndoIcon } from './Icons';
import s from './UndoButton.module.css';

/** Deshace el último cambio (vida, contadores, marcas o ronda) y dice cuál fue. */
export function UndoButton({ align = 'center' }: { align?: 'center' | 'right' }) {
  const last = useApp((st) => st.undo[st.undo.length - 1]);
  const undoChange = useApp((st) => st.undoChange);
  const [msg, setMsg] = useState('');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <span className={s.wrap}>
      <button
        className={s.btn}
        disabled={!last}
        aria-label={last ? `Deshacer: ${last.label}` : 'Deshacer'}
        onClick={() => {
          const label = undoChange();
          if (!label) return;
          setMsg(`Deshecho: ${label}`);
          clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setMsg(''), 2500);
        }}
      >
        <UndoIcon />
      </button>
      <span className={s.msg} data-align={align} data-on={!!msg || undefined} role="status">{msg}</span>
    </span>
  );
}
