import { useEffect, useRef } from 'react';
import { Navigate } from 'react-router-dom';
import { CenterHub } from '../components/CenterHub';
import { PlayerTile } from '../components/PlayerTile/PlayerTile';
import { SeatGrid } from '../components/SeatGrid';
import { playerClockNow } from '../logic/clock';
import { tableLayout } from '../logic/layout';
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
  const style = useApp((st) => st.layout);
  const tablet = useIsTablet();
  const now = useNow(250);
  useZeroVibration(game, now);

  if (!game) return <Navigate to="/nueva" replace />;

  const n = game.players.length;
  const layout = tableLayout(n, tablet, style);
  const bySeat = (seat: number) => game.players.find((p) => p.seat === seat)!;

  return (
    <main className={s.table} data-players={n}>
      <SeatGrid
        layout={layout}
        hub={<CenterHub game={game} now={now} />}
        renderSeat={(c) => (
          <PlayerTile
            game={game}
            player={bySeat(c.seat)}
            variant={c.variant}
            mirror={c.mirror}
            now={now}
            lifeSize={c.variant === 'large' ? c.lifeSize : undefined}
          />
        )}
      />
    </main>
  );
}
