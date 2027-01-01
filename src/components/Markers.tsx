import { MARKER_NAMES } from '../logic/history';
import type { Game, Marker, Player } from '../logic/types';
import { useApp } from '../state/store';
import { CrownIcon, DungeonIcon } from './Icons';
import s from './Markers.module.css';

export const MARKER_ICONS: Record<Marker, () => React.JSX.Element> = { monarch: CrownIcon, initiative: DungeonIcon };
export const MARKERS: Marker[] = ['monarch', 'initiative'];

/** Marcas en juego: encendida en quien la tiene; en los demás, un toque se la lleva. */
export function Markers({ game, player }: { game: Game; player: Player }) {
  const setMarker = useApp((st) => st.setMarker);
  const inPlay = MARKERS.filter((m) => game[m] !== null);
  if (!inPlay.length) return null;
  return (
    <div className={s.markers}>
      {inPlay.map((m) => {
        const Icon = MARKER_ICONS[m];
        const has = game[m] === player.id;
        return (
          <button
            key={m}
            className={s.marker}
            aria-pressed={has}
            aria-label={has ? `${player.name} tiene ${m === 'monarch' ? 'el monarca' : 'la iniciativa'}` : `Dar ${MARKER_NAMES[m]} a ${player.name}`}
            onClick={() => setMarker(m, player.id)}
          >
            <Icon />
          </button>
        );
      })}
    </div>
  );
}
