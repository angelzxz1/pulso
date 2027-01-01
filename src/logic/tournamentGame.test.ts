import { describe, expect, it } from 'vitest';
import { setOut } from './counters';
import { changePlayer } from './history';
import { DEFAULT_RULES, addPlayers, createTournament, prepareRound, startRound } from './tournament';
import { createTournamentGame, loseOnTime, suggestPlaces, tapWithRules, trackOuts } from './tournamentGame';
import type { Game } from './types';

const MIN = 60_000;
const t = startRound(prepareRound(addPlayers(createTournament('P', DEFAULT_RULES, 1), ['A', 'B', 'C', 'D']), 2), 3);
const table = t.rounds[0].tables[0];
const [a, b, c, d] = table.playerIds;
const game = (timeout: 'turn' | 'now' | 'warn' = 'turn') => createTournamentGame({ ...t, rules: { ...t.rules, timeout } }, table, 0);
const out = (g: Game, id: string, yes = true) => trackOuts(changePlayer(g, [], id, (p) => setOut(p, yes), 0).game);

describe('partida de torneo', () => {
  it('usa los jugadores, el tiempo y la mesa del torneo', () => {
    const g = game();
    expect(g.players.map((p) => p.id)).toEqual(table.playerIds);
    expect(g.players[0].clockMs).toBe(13 * MIN);
    expect(Object.keys(g.players[0].commanderDamage)).toEqual([b, c, d]);
    expect(g.tournament).toMatchObject({ id: t.id, tableId: table.id, round: 1, table: 1 });
  });

  it('propone los puestos por orden de eliminación', () => {
    let g = out(out(game(), c), a);
    expect(suggestPlaces(g)).toEqual({ [a]: 3, [c]: 4 });
    g = out(g, c, false);
    expect(suggestPlaces(g)).toEqual({ [a]: 4 });
    expect(suggestPlaces(out(out(g, c), d))).toEqual({ [b]: 1, [d]: 2, [c]: 3, [a]: 4 });
  });

  it('sin tiempo pierde al pasar el turno, también si antes pausó', () => {
    const g = tapWithRules(game(), [], a, 0).game;
    expect(tapWithRules(g, [], b, 12 * MIN).game.players[0].outOverride).toBeUndefined();
    const lost = tapWithRules(g, [], b, 14 * MIN);
    expect(lost.game.players[0].outOverride).toBe('out');
    expect(lost.game.runningPlayerId).toBe(b);
    expect(lost.undo).toHaveLength(1);
    const paused = tapWithRules(g, [], a, 14 * MIN).game;
    expect(paused.players[0].outOverride).toBeUndefined();
    expect(tapWithRules(paused, [], b, 15 * MIN).game.players[0].outOverride).toBe('out');
  });

  it('"solo se avisa" no elimina; la mesa puede dejar que siga', () => {
    const warn = tapWithRules(game('warn'), [], a, 0).game;
    expect(tapWithRules(warn, [], b, 14 * MIN).game.players[0].outOverride).toBeUndefined();
    const now = tapWithRules(game('now'), [], a, 0).game;
    expect(loseOnTime(now, [], a, 12 * MIN).game).toBe(now);
    expect(loseOnTime(now, [], a, 13 * MIN).game.players[0].outOverride).toBe('out');
    const stays = { ...now, players: now.players.map((p) => ({ ...p, outOverride: 'in' as const })) };
    expect(loseOnTime(stays, [], a, 13 * MIN).game).toBe(stays);
  });
});
