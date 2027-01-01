import { useState } from 'react';
import s from '../screens/Tournament.module.css';
import { Pills, Sheet, controls as c } from './Controls';

const PLACES = [1, 2, 3, 4, 5, 6];

/** Puesto de cada jugador de una mesa. */
export function ResultSheet(props: {
  title: string;
  players: { id: string; name: string }[];
  places: Record<string, number>;
  help?: string;
  saveLabel?: string;
  closeLabel?: string;
  /** Otra salida: borrar el resultado, descartar la partida. */
  extra?: { label: string; onClick: () => void };
  onClose: () => void;
  onSave: (places: Record<string, number>) => void;
}) {
  const { players } = props;
  const [places, setPlaces] = useState(props.places);
  const winners = players.filter((p) => places[p.id] === 1);
  const valid = players.every((p) => places[p.id]) && winners.length > 0;
  return (
    <Sheet title={props.title} onClose={props.onClose}>
      <p className={s.help}>{props.help ?? 'Elige el puesto de cada uno. Si cayeron a la vez, ponles el mismo.'}</p>
      {players.map((p) => (
        <div key={p.id} className={s.placeRow}>
          <span className={s.name}>{p.name}</span>
          <Pills label={`Puesto de ${p.name}`} options={PLACES.slice(0, players.length)} value={places[p.id]} onChange={(v) => setPlaces({ ...places, [p.id]: v })} />
        </div>
      ))}
      {players.length > 2 && (
        <button
          className={c.secondary}
          disabled={winners.length !== 1}
          onClick={() => setPlaces(Object.fromEntries(players.map((p) => [p.id, p === winners[0] ? 1 : 2])))}
        >
          {winners.length === 1 ? `${winners[0].name} eliminó a todos a la vez` : 'Eliminó a todos a la vez (elige quién ganó)'}
        </button>
      )}
      {props.extra && <button className={c.secondary} onClick={props.extra.onClick}>{props.extra.label}</button>}
      <div className={c.row}>
        <button className={c.ghost} onClick={props.onClose}>{props.closeLabel ?? 'Cancelar'}</button>
        <button className={c.primary} disabled={!valid} onClick={() => props.onSave(places)}>{props.saveLabel ?? 'Guardar'}</button>
      </div>
    </Sheet>
  );
}
