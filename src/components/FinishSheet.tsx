import { useState } from 'react';
import type { Game } from '../logic/types';
import { useApp } from '../state/store';
import { Sheet, controls as c } from './Controls';
import s from './FinishSheet.module.css';

/** Terminar la partida: quién ganó, y guardarla en "Partidas guardadas". */
export function FinishSheet(props: {
  game: Game;
  title: string;
  /** Ganador propuesto; sin él hay que elegir. */
  winner?: string | null;
  saveLabel: string;
  onSaved?: () => void;
  onClose: () => void;
  closeLabel: string;
  discard?: { label: string; onClick: () => void };
}) {
  const saveGame = useApp((st) => st.saveGame);
  const [winner, setWinner] = useState<string | null | undefined>(props.winner);
  const players = [...props.game.players].sort((a, b) => a.seat - b.seat);
  return (
    <Sheet title={props.title} onClose={props.onClose}>
      <div className={c.field}>
        <span className={c.fieldLabel}>¿Quién ganó?</span>
        <div className={s.options} role="radiogroup" aria-label="Ganador">
          {players.map((p) => (
            <button key={p.id} role="radio" aria-checked={winner === p.id} className={s.option} onClick={() => setWinner(p.id)}>
              <span className={s.dot} style={{ background: p.color }} />
              <span className={s.name}>{p.name}</span>
            </button>
          ))}
          <button role="radio" aria-checked={winner === null} className={s.option} onClick={() => setWinner(null)}>
            <span className={s.name}>Empate o nadie</span>
          </button>
        </div>
      </div>
      <button
        className={c.primary}
        disabled={winner === undefined}
        onClick={() => {
          saveGame(winner ?? null);
          props.onSaved?.();
        }}
      >
        {props.saveLabel}
      </button>
      <div className={c.row}>
        <button className={c.ghost} onClick={props.onClose}>{props.closeLabel}</button>
        {props.discard && <button className={c.ghost} onClick={props.discard.onClick}>{props.discard.label}</button>}
      </div>
    </Sheet>
  );
}
