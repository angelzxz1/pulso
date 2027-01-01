import { settle, tapClock } from './clock';
import { isOut, setOut } from './counters';
import { createGame } from './game';
import { openTable, type LiveView, type Saves } from './live';
import { changePlayer, type UndoEntry } from './history';
import { minutesFor, type Tournament, type TournamentTable } from './tournament';
import { PLAYER_COLORS, type Game, type GameSettings } from './types';

/** La partida de una mesa: los jugadores conservan su ID del torneo y el reloj sigue sus reglas. */
export function createTournamentGame(t: Tournament, table: TournamentTable, now: number): Game {
  const name = new Map(t.players.map((p) => [p.id, p.name]));
  const n = table.playerIds.length as GameSettings['playerCount'];
  const game = createGame(
    { playerCount: n, startingLife: 40, clockMode: 'bank', bankMinutes: minutesFor(t.rules, n), perTurnMinutes: 3 },
    table.playerIds.map((id, i) => ({ name: name.get(id) ?? '', color: PLAYER_COLORS[i] })),
    now,
  );
  const ids = table.playerIds;
  return {
    ...game,
    players: game.players.map((p, i) => ({
      ...p, id: ids[i], commanderDamage: Object.fromEntries(ids.filter((id) => id !== ids[i]).map((id) => [id, 0])),
    })),
    tournament: {
      id: t.id, tableId: table.id, round: t.rounds.length, table: t.rounds.at(-1)!.tables.findIndex((x) => x.id === table.id) + 1,
      timeout: t.rules.timeout, outs: [],
    },
  };
}

/**
 * Por qué no se puede seguir la partida en este teléfono:
 * la mesa quedó libre, la lleva otro, ya no está en juego, el teléfono ya no tiene jugador,
 * o la lleva este pero otro jugó mientras tanto.
 */
export type TableLock = 'free' | 'moved' | 'done' | 'seat' | 'stale';

export function tableLock(view: (LiveView & { saves?: Saves }) | null, you: string | null, tableId: string): TableLock | null {
  if (!view) return null;
  if (!openTable(view.doc, tableId)) return 'done';
  if (!you) return 'seat';
  const holder = view.phones[tableId];
  if (!holder) return 'free';
  if (holder !== you) return 'moved';
  return view.saves?.[tableId] === 'other' ? 'stale' : null;
}

/** Lleva el orden en que cayeron los jugadores. Quien vuelve a la partida sale de la lista. */
export function trackOuts(game: Game): Game {
  const { tournament } = game;
  if (!tournament) return game;
  const out = game.players.filter(isOut).map((p) => p.id);
  const kept = tournament.outs.filter((id) => out.includes(id));
  const outs = [...kept, ...out.filter((id) => !kept.includes(id))];
  if (outs.length === tournament.outs.length && outs.every((id, i) => id === tournament.outs[i])) return game;
  return { ...game, tournament: { ...tournament, outs } };
}

/**
 * Puestos propuestos, del último en caer al primero. Si queda más de uno en pie (límite de
 * tiempo, abandono) esos van sin puesto: la mesa tiene que elegirlo.
 */
export function suggestPlaces(game: Game): Record<string, number> {
  const outs = game.tournament?.outs ?? [];
  const standing = game.players.length - outs.length;
  return Object.fromEntries(game.players.flatMap((p) => {
    const i = outs.indexOf(p.id);
    if (i < 0) return standing === 1 ? [[p.id, 1]] : [];
    return [[p.id, standing + outs.length - i]];
  }));
}

/** Como `tapClock`, y además pierde quien pasa el turno sin tiempo, si las reglas lo dicen. */
export function tapWithRules(game: Game, undo: UndoEntry[], playerId: string, now: number): { game: Game; undo: UndoEntry[] } {
  const next = tapClock(game, playerId, now);
  const last = game.lastRunningPlayerId;
  if (game.tournament?.timeout !== 'turn' || !last || !next.runningPlayerId || next.runningPlayerId === last) return { game: next, undo };
  return loseOnTime(next, undo, last, now);
}

/** Elimina a quien se quedó sin tiempo, salvo que la mesa haya decidido que siga. Se puede deshacer. */
export function loseOnTime(game: Game, undo: UndoEntry[], playerId: string, now: number): { game: Game; undo: UndoEntry[] } {
  const p = settle(game, now).players.find((x) => x.id === playerId);
  if (!p || p.clockMs > 0 || p.outOverride || isOut(p)) return { game, undo };
  return changePlayer(game, undo, playerId, (x) => setOut(x, true), now);
}
