import { totalClockMs } from './clock';
import { newId } from './id';
import type { Game, GameSettings, Player } from './types';

export interface SeatConfig {
  name: string;
  color: string;
}

export function createPlayer(seat: number, cfg: SeatConfig, s: GameSettings): Player {
  return {
    id: newId(),
    seat,
    name: cfg.name,
    color: cfg.color,
    life: s.startingLife,
    poison: 0,
    energy: 0,
    experience: 0,
    commanderTax: 0,
    mana: { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 },
    commanderDamage: {},
    linkCommanderDamageToLife: true,
    tokens: [],
    clockMs: totalClockMs(s),
  };
}

export function createGame(settings: GameSettings, seats: SeatConfig[], now: number): Game {
  const players = seats.slice(0, settings.playerCount).map((c, i) => createPlayer(i, c, settings));
  for (const p of players) {
    p.commanderDamage = Object.fromEntries(players.filter((o) => o.id !== p.id).map((o) => [o.id, 0]));
  }
  return {
    id: newId(),
    settings: { ...settings },
    players,
    runningPlayerId: null,
    runningSince: null,
    lastRunningPlayerId: null,
    elapsedMs: 0,
    startedAt: now,
  };
}
