import { useNavigate } from 'react-router-dom';
import { elapsedNow, formatDuration, isPaused } from '../logic/clock';
import type { Game } from '../logic/types';
import { MenuIcon } from './Icons';
import s from './CenterHub.module.css';

export function CenterHub({ game, now }: { game: Game; now: number }) {
  const nav = useNavigate();
  const paused = isPaused(game);
  return (
    <div className={s.hub}>
      <button className={s.menu} onClick={() => nav('/menu')}>
        <MenuIcon /> Menú
      </button>
      <div className={s.time}>
        <span className={s.label}>{paused ? 'En pausa' : 'Partida'}</span>
        <span className={`${s.value} num`}>{formatDuration(elapsedNow(game, now))}</span>
      </div>
    </div>
  );
}
