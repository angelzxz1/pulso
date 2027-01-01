import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { CenterHub } from '../components/CenterHub';
import { FinishSheet } from '../components/FinishSheet';
import { PlayerTile } from '../components/PlayerTile/PlayerTile';
import { SeatGrid } from '../components/SeatGrid';
import { isOut } from '../logic/counters';
import { randomInt } from '../logic/dice';
import { alive } from '../logic/history';
import { tableLayout } from '../logic/layout';
import { notStarted } from '../logic/turns';
import { useIsTablet, useNow, useReducedMotion } from '../state/hooks';
import { vibrateOnce } from '../state/platform';
import { useApp } from '../state/store';
import s from './Table.module.css';

/** Espera antes de proponer terminar, por si el último toque fue un error. */
const END_PROMPT_MS = 1500;

/** Sorteo: la luz recorre los cuadros, cada vez más lento, hasta quien empieza. */
function useStarterDraw() {
  const setStarter = useApp((st) => st.setStarter);
  const reduced = useReducedMotion();
  const [spot, setSpot] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const draw = useCallback(() => {
    const game = useApp.getState().game;
    if (!game) return;
    clearTimeout(timer.current);
    const seats = game.players.filter((p) => !isOut(p)).sort((a, b) => a.seat - b.seat);
    if (!seats.length) return;
    const pick = randomInt(seats.length) - 1;
    const total = reduced ? 0 : seats.length * Math.ceil(12 / seats.length) + pick;
    const step = (i: number) => {
      if (i >= total) {
        setSpot(null);
        setStarter(seats[pick].id);
        vibrateOnce();
        return;
      }
      setSpot(seats[i % seats.length].id);
      timer.current = window.setTimeout(() => step(i + 1), 70 + 260 * (i / total) ** 2);
    };
    step(0);
  }, [reduced, setStarter]);

  return { spot, draw };
}

export function Table() {
  const game = useApp((st) => st.game);
  const style = useApp((st) => st.layout);
  const dismissEnd = useApp((st) => st.dismissEnd);
  const tablet = useIsTablet();
  const now = useNow(250);
  const { spot, draw } = useStarterDraw();

  // El Menú también puede pedir el sorteo.
  const nav = useNavigate();
  const asked = !!(useLocation().state as { draw?: boolean } | null)?.draw;
  useEffect(() => {
    if (!asked) return;
    draw();
    nav('/mesa', { replace: true, state: null });
  }, [asked, draw, nav]);

  const over = !!game && !game.endDismissed && alive(game).length <= 1;
  const [ending, setEnding] = useState(false);
  useEffect(() => {
    setEnding(false);
    if (!over) return;
    const id = setTimeout(() => setEnding(true), END_PROMPT_MS);
    return () => clearTimeout(id);
  }, [over, game?.players]);

  if (!game) return <Navigate to="/nueva" replace />;

  const n = game.players.length;
  const layout = tableLayout(n, tablet, style);
  const bySeat = (seat: number) => game.players.find((p) => p.seat === seat)!;
  const winner = alive(game)[0];

  return (
    <main className={s.table} data-players={n}>
      <SeatGrid
        layout={layout}
        hub={<CenterHub game={game} now={now} drawing={!!spot} onDraw={draw} />}
        renderSeat={(c) => {
          const player = bySeat(c.seat);
          return (
            <PlayerTile
              game={game}
              player={player}
              variant={c.variant}
              mirror={c.mirror}
              now={now}
              lifeSize={c.variant === 'large' ? c.lifeSize : undefined}
              lit={spot ? spot === player.id : notStarted(game) && game.starterId === player.id}
            />
          );
        }}
      />
      {over && ending && (
        <FinishSheet
          game={game}
          title={winner ? `Ganó ${winner.name}` : 'No queda nadie en pie'}
          winner={winner?.id ?? null}
          saveLabel="Guardar y terminar"
          closeLabel="Seguir jugando"
          onClose={dismissEnd}
        />
      )}
    </main>
  );
}
