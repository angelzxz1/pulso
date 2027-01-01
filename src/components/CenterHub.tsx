import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { elapsedNow, formatDuration, isPaused } from '../logic/clock';
import { notStarted } from '../logic/turns';
import type { Game } from '../logic/types';
import { useApp } from '../state/store';
import { MenuIcon } from './Icons';
import { UndoButton } from './UndoButton';
import s from './CenterHub.module.css';

export function CenterHub({ game, now, drawing, onDraw }: { game: Game; now: number; drawing: boolean; onDraw: () => void }) {
  const nav = useNavigate();
  const stepRound = useApp((st) => st.stepRound);
  // Una vez que hubo un cambio, el botón de deshacer se queda (y con él, el aviso de lo que deshizo).
  const undoable = useApp((st) => st.undo.length > 0);
  const [touched, setTouched] = useState(false);
  if (undoable && !touched) setTouched(true);
  const paused = isPaused(game);
  // Antes de que pase nada: sortear quién empieza. Después (o ya sorteado), deshacer y la ronda.
  const fresh = drawing || (notStarted(game) && !game.starterId && !undoable && !touched && game.players.every((p) => p.log.length === 0));
  return (
    <div className={s.hub}>
      <button className={s.menu} onClick={() => nav('/menu')} disabled={drawing}>
        <MenuIcon /> Menú
      </button>
      {!fresh && <UndoButton />}
      <div className={s.time}>
        <span className={s.label}>{paused ? 'En pausa' : 'Partida'}</span>
        <span className={`${s.value} num`}>{formatDuration(elapsedNow(game, now))}</span>
      </div>
      {fresh ? (
        <button className={s.menu} onClick={onDraw} disabled={drawing}>¿Quién empieza?</button>
      ) : game.settings.clockMode === 'none' ? (
        // Sin reloj no hay forma de saber cuándo pasa el turno: la ronda se avanza a mano.
        <button className={s.round} onClick={() => stepRound(1)} aria-label={`Ronda ${game.round}. Pasar a la ${game.round + 1}`}>
          <span className={s.label}>Ronda</span>
          <span className={`${s.value} num`}>{game.round} <span className={s.next}>+</span></span>
        </button>
      ) : (
        <div className={s.time2}>
          <span className={s.label}>Ronda {game.round}</span>
          <span className={`${s.value} num`}>Turno {game.turn || '–'}</span>
        </div>
      )}
    </div>
  );
}
