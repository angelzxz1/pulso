import { useEffect, useRef } from 'react';
import { Navigate } from 'react-router-dom';
import { CenterHub } from '../components/CenterHub';
import { PlayerTile } from '../components/PlayerTile/PlayerTile';
import { playerClockNow } from '../logic/clock';
import { tableLayout, type TileVariant } from '../logic/layout';
import type { Game } from '../logic/types';
import { useIsTablet, useNow } from '../state/hooks';
import { vibrateOnce } from '../state/platform';
import { useApp } from '../state/store';
import s from './Table.module.css';

/** Vibra una vez cuando el reloj que corre cruza 0. */
function useZeroVibration(game: Game | null, now: number) {
  const prev = useRef<{ id: string; ms: number } | null>(null);
  useEffect(() => {
    if (!game || game.settings.clockMode === 'none' || !game.runningPlayerId) {
      prev.current = null;
      return;
    }
    const p = game.players.find((x) => x.id === game.runningPlayerId);
    if (!p) return;
    const ms = playerClockNow(game, p, now);
    if (prev.current?.id === p.id && prev.current.ms > 0 && ms <= 0) vibrateOnce();
    prev.current = { id: p.id, ms };
  }, [game, now]);
}

export function Table() {
  const game = useApp((st) => st.game);
  const tablet = useIsTablet();
  const now = useNow(250);
  useZeroVibration(game, now);

  if (!game) return <Navigate to="/nueva" replace />;

  const n = game.players.length;
  const layout = tableLayout(n, tablet);
  const bySeat = (seat: number) => game.players.find((p) => p.seat === seat)!;

  const lifeSize = (variant: TileVariant, rowCount: number) => {
    if (variant !== 'large') return undefined;
    return n === 2 ? 140 : rowCount === 1 ? 120 : undefined;
  };

  const row = (seats: number[], variant: TileVariant, top: boolean) => (
    <div
      className={`${s.row} ${top ? s.top : ''}`}
      data-compact={variant === 'compact' || undefined}
      style={{ gridTemplateColumns: `repeat(${seats.length}, minmax(0, 1fr))` }}
    >
      {/* La fila de arriba se gira 180°: se invierte el orden del DOM para que en pantalla quede izq → der como en §8. */}
      {(top ? [...seats].reverse() : seats).map((seat) => (
        <PlayerTile
          key={seat}
          game={game}
          player={bySeat(seat)}
          variant={variant}
          now={now}
          lifeSize={lifeSize(variant, seats.length)}
        />
      ))}
    </div>
  );

  return (
    <main className={`${s.table} ${tablet ? s.tablet : ''}`} data-players={n}>
      {row(layout.top, layout.topVariant, true)}
      <CenterHub game={game} now={now} />
      {row(layout.bottom, layout.bottomVariant, false)}
    </main>
  );
}
