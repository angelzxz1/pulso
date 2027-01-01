import { isOut } from './counters';
import type { Game, Player } from './types';

/** Siguiente jugador en orden de asiento que sigue en juego. */
export function nextAlive(players: Player[], fromId: string): Player | null {
  const bySeat = [...players].sort((a, b) => a.seat - b.seat);
  const from = bySeat.findIndex((p) => p.id === fromId);
  for (let i = 1; i < bySeat.length; i++) {
    const p = bySeat[(from + i) % bySeat.length];
    if (!isOut(p)) return p;
  }
  return null;
}

/**
 * Cuenta el turno cuando el reloj pasa al SIGUIENTE jugador en la mesa. Si pasa a otro,
 * es alguien que responde en el turno ajeno y no cuenta. La ronda sube al llegar a quien
 * empezó (o al saltarlo, si ya está eliminado).
 */
export function advanceTurn(game: Game, playerId: string): Game {
  if (!game.turnPlayerId) return { ...game, turnPlayerId: playerId, firstPlayerId: playerId, turn: 1 };
  if (playerId === game.turnPlayerId || nextAlive(game.players, game.turnPlayerId)?.id !== playerId) return game;
  const n = game.players.length;
  const seat = (id: string | null) => game.players.find((p) => p.id === id)?.seat ?? 0;
  const from = seat(game.turnPlayerId);
  const ahead = (id: string | null) => (seat(id) - from + n) % n || n;
  const newRound = ahead(game.firstPlayerId) <= ahead(playerId);
  return { ...game, turnPlayerId: playerId, turn: game.turn + 1, round: game.round + (newRound ? 1 : 0) };
}

/** Todavía no empezó nadie: se puede sortear. */
export const notStarted = (g: Game) => !g.turnPlayerId && g.round === 1;
