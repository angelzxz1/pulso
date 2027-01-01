import { describe, expect, it } from 'vitest';
import { setOut } from './counters';
import { changePlayer } from './history';
import { DEFAULT_RULES, addPlayers, createTournament, prepareRound, startRound } from './tournament';
import { pauseGame } from './clock';
import { addToken, adjustCommanderDamage } from './counters';
import { savedGameOk } from './live';
import { createTournamentGame, loseOnTime, suggestPlaces, tableLock, tapWithRules, trackOuts } from './tournamentGame';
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

describe('respaldo y cambio de teléfono', () => {
  it('acepta una partida real en pausa y rechaza las rotas o de otra mesa', () => {
    let g = tapWithRules(game(), [], a, 0).game;
    g = changePlayer(g, [], b, (p) => adjustCommanderDamage(p, a, 7), 1000).game;
    g = changePlayer(g, [], c, (p) => addToken(p, 'Tesoro', '', 2), 1000).game;
    g = out(g, d);
    const saved = JSON.parse(JSON.stringify(pauseGame(g, 5000)));
    const ok = (v: unknown, id = table.id, ids = table.playerIds) => savedGameOk(v, id, ids);
    expect(saved.players[0].clockMs).toBe(13 * MIN - 5000);
    expect(ok(saved)).toBe(true);
    expect(ok(JSON.parse(JSON.stringify(g)))).toBe(false);
    expect(ok(saved, 'otra')).toBe(false);
    expect(ok(saved, table.id, [a, b, c])).toBe(false);
    for (const bad of [null, {}, { ...saved, players: [] }, { ...saved, monarch: 'nadie' }, { ...saved, turn: null },
      { ...saved, players: saved.players.map((p: object) => ({ ...p, log: null })) },
      { ...saved, players: saved.players.map((p: object) => ({ ...p, color: 'url(x)' })) },
      { ...saved, players: saved.players.map(() => saved.players[0]) }]) expect(ok(bad)).toBe(false);
  });

  it('dice por qué este teléfono no puede seguir', () => {
    const view = { version: 1, doc: t, seats: { [a]: true, [b]: true }, phones: { [table.id]: a } };
    expect(tableLock(null, a, table.id)).toBeNull();
    expect(tableLock(view, a, table.id)).toBeNull();
    expect(tableLock({ ...view, saves: { [table.id]: 'mine' } }, a, table.id)).toBeNull();
    expect(tableLock({ ...view, saves: { [table.id]: 'other' } }, a, table.id)).toBe('stale');
    expect(tableLock(view, b, table.id)).toBe('moved');
    expect(tableLock(view, null, table.id)).toBe('seat');
    expect(tableLock({ ...view, phones: {} }, a, table.id)).toBe('free');
    expect(tableLock(view, a, 'otra')).toBe('done');
  });
});
