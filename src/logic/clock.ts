import type { Game, GameSettings, Player } from './types';

const MIN = 60_000;
export const ALERT_MS = 5 * MIN;

/** Tiempo total del reloj (100 % de la barra). */
export function totalClockMs(s: GameSettings): number {
  if (s.clockMode === 'bank') return s.bankMinutes * MIN;
  if (s.clockMode === 'perTurn') return s.perTurnMinutes * MIN;
  return 0;
}

/** Suma el tramo en curso al jugador que corre y a la duración, y reinicia el tramo en `now`. */
export function settle(game: Game, now: number): Game {
  if (game.settings.clockMode === 'none') return game;
  if (!game.runningPlayerId || game.runningSince == null) return game;
  const delta = Math.max(0, now - game.runningSince);
  return {
    ...game,
    elapsedMs: game.elapsedMs + delta,
    runningSince: now,
    players: game.players.map((p) =>
      p.id === game.runningPlayerId ? { ...p, clockMs: p.clockMs - delta } : p,
    ),
  };
}

/** §6.1: tocar la zona de reloj de un jugador. */
export function tapClock(game: Game, playerId: string, now: number): Game {
  if (game.settings.clockMode === 'none') return game;
  if (!game.players.some((p) => p.id === playerId)) return game;
  const g = settle(game, now);

  if (g.runningPlayerId === playerId) {
    return { ...g, runningPlayerId: null, runningSince: null };
  }

  const passing = g.lastRunningPlayerId !== null && g.lastRunningPlayerId !== playerId;
  const players = passing
    ? g.players.map((p) => {
        if (p.id !== playerId) return p;
        if (g.settings.clockMode === 'bank') return { ...p, clockMs: p.clockMs + g.settings.bonusSeconds * 1000 };
        return { ...p, clockMs: g.settings.perTurnMinutes * MIN };
      })
    : g.players;

  return { ...g, players, runningPlayerId: playerId, runningSince: now, lastRunningPlayerId: playerId };
}

/** Tiempo restante que se ve ahora para un jugador. */
export function playerClockNow(game: Game, player: Player, now: number): number {
  if (game.runningPlayerId === player.id && game.runningSince != null) {
    return player.clockMs - Math.max(0, now - game.runningSince);
  }
  return player.clockMs;
}

/** Duración de la partida que se ve ahora. */
export function elapsedNow(game: Game, now: number): number {
  if (game.settings.clockMode === 'none') return Math.max(0, now - game.startedAt);
  if (game.runningPlayerId && game.runningSince != null) {
    return game.elapsedMs + Math.max(0, now - game.runningSince);
  }
  return game.elapsedMs;
}

export function isPaused(game: Game): boolean {
  return game.settings.clockMode !== 'none' && game.runningPlayerId === null;
}

/** Fracción de la barra (0..1). */
export function barFraction(ms: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, ms / total));
}

/** m:ss, h:mm:ss si pasa de una hora, con "-" si es negativo. */
export function formatClock(ms: number): string {
  const neg = ms < 0;
  // Redondeo hacia arriba en positivo (0:01 hasta llegar a 0) y hacia abajo en negativo.
  const totalSec = neg ? Math.floor(-ms / 1000) : Math.ceil(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const ss = String(s).padStart(2, '0');
  const body = h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  return neg && totalSec > 0 ? `-${body}` : body;
}

/** Duración de la partida: siempre h:mm:ss. */
export function formatDuration(ms: number): string {
  const totalSec = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
