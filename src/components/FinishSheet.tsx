import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Game } from '../logic/types';
import { useApp } from '../state/store';
import { suggestPlaces } from '../logic/tournamentGame';
import { useTournaments } from '../state/tournaments';
import { Sheet, controls as c } from './Controls';
import { ResultSheet } from './ResultSheet';
import s from './FinishSheet.module.css';

interface Props {
  game: Game;
  title: string;
  /** Ganador propuesto; sin él hay que elegir. */
  winner?: string | null;
  saveLabel: string;
  onSaved?: () => void;
  onClose: () => void;
  closeLabel: string;
  discard?: { label: string; onClick: () => void };
}

/** Terminar la partida: quién ganó, y guardarla en "Partidas guardadas". En una mesa de torneo, los puestos. */
export function FinishSheet(props: Props) {
  return props.game.tournament ? <FinishTable {...props} table={props.game.tournament} /> : <FinishGame {...props} />;
}

/** Al enviar se vuelve a la pantalla del torneo. */
function FinishTable({ game, table, title, closeLabel, onClose, discard }: Props & { table: NonNullable<Game['tournament']> }) {
  const saveGame = useApp((st) => st.saveGame);
  const patch = useTournaments((st) => st.patchJoined);
  const nav = useNavigate();
  return (
    <ResultSheet
      title={title}
      help={`Mesa ${table.table}, ronda ${table.round}. Revisen los puestos antes de enviarlos. Si cayeron a la vez, ponles el mismo.`}
      players={[...game.players].sort((a, b) => a.seat - b.seat)}
      places={suggestPlaces(game)}
      saveLabel="Enviar resultado"
      closeLabel={closeLabel}
      extra={discard}
      onClose={onClose}
      onSave={(places) => {
        const first = game.players.filter((p) => places[p.id] === 1);
        patch(table.id, { pending: { tableId: table.tableId, places } });
        saveGame(first.length === 1 ? first[0].id : null);
        nav(`/entrar/${table.id}`, { replace: true });
      }}
    />
  );
}

function FinishGame(props: Props) {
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
