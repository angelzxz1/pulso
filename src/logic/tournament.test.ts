import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULES, active, addPlayers, createTournament, currentRound, dropPlayer, editTables, movePlayer, normalizePlaces,
  prepareRound, renamePlayer, reshuffle, restorePlayer, resultsCsv, roundDone, setResult, standings, standingsCsv, startRound,
  swapPlayers, tablePoints, tableSizes, tablesOk, type Tournament,
} from './tournament';

const last = (n: number) => n; // "azar" que no mueve nada
const make = (n: number, rules = {}) =>
  addPlayers(createTournament('T', { ...DEFAULT_RULES, ...rules }, 0), Array.from({ length: n }, (_, i) => `J${i + 1}`));
const begin = (t: Tournament) => startRound(prepareRound(t, 1, last), 2);
const id = (t: Tournament, name: string) => t.players.find((p) => p.name === name)!.id;
/** Anota todas las mesas de la ronda actual en el orden en que están sentados. */
const playAll = (t: Tournament) =>
  currentRound(t)!.tables.reduce(
    (acc, x) => setResult(acc, acc.rounds.length - 1, x.id, Object.fromEntries(x.playerIds.map((p, i) => [p, i + 1]))), t);

describe('mesas', () => {
  it('las menos posibles y parejas', () => {
    expect([2, 3, 5, 6, 7, 9, 10, 12, 13].map(tableSizes)).toEqual(
      [[2], [3], [3, 2], [3, 3], [4, 3], [3, 3, 3], [4, 3, 3], [4, 4, 4], [4, 3, 3, 3]]);
    for (let n = 6; n < 200; n++) {
      const s = tableSizes(n);
      expect(s.reduce((a, b) => a + b)).toBe(n);
      expect(Math.min(...s)).toBeGreaterThanOrEqual(3);
      expect(Math.max(...s)).toBeLessThanOrEqual(4);
    }
  });
  it('la segunda ronda agrupa por puntaje', () => {
    let t = prepareRound(playAll(begin(make(8))), 3, last);
    const pts = new Map(standings(t).map((s) => [s.player.id, s.points]));
    expect(currentRound(t)!.tables.map((x) => x.playerIds.map((p) => pts.get(p)))).toEqual([[5, 5, 2, 2], [1, 1, 0, 0]]);
    t = reshuffle(t);
    expect(currentRound(t)!.tables.map((x) => x.playerIds.map((p) => pts.get(p)))).toEqual([[5, 5, 2, 2], [1, 1, 0, 0]]);
  });
  it('reparte a cada jugador exactamente una vez, al azar', () => {
    const t = prepareRound(make(23), 1);
    expect(currentRound(t)!.tables.flatMap((x) => x.playerIds).sort()).toEqual(t.players.map((p) => p.id).sort());
  });
  it('mover, intercambiar, mesa nueva y mesa vacía', () => {
    let t = prepareRound(make(7), 1, last);
    const [a, b] = currentRound(t)!.tables;
    t = swapPlayers(t, a.playerIds[0], b.playerIds[0]);
    expect(currentRound(t)!.tables[0].playerIds[0]).toBe(b.playerIds[0]);
    t = movePlayer(t, a.playerIds[0], null);
    expect(currentRound(t)!.tables.map((x) => x.playerIds.length)).toEqual([4, 2, 1]);
    expect(tablesOk(currentRound(t)!)).toBe(false);
    expect(startRound(t, 5)).toBe(t);
    t = movePlayer(t, a.playerIds[0], b.id);
    expect(currentRound(t)!.tables.map((x) => x.playerIds.length)).toEqual([4, 3]);
  });
  it('con la ronda en juego no se mueven; se puede volver a editar si no hay resultados', () => {
    const t = begin(make(8));
    const [a, b] = currentRound(t)!.tables;
    expect(movePlayer(t, a.playerIds[0], b.id)).toBe(t);
    expect(currentRound(editTables(t))!.startedAt).toBeNull();
    const one = setResult(t, 0, a.id, Object.fromEntries(a.playerIds.map((p, i) => [p, i + 1])));
    expect(editTables(one)).toBe(one);
  });
});

describe('jugadores', () => {
  it('no repite nombres y nadie entra después de empezar', () => {
    const t = addPlayers(make(3), [' j1 ', 'Ana', '', 'ana']);
    expect(t.players.map((p) => p.name)).toEqual(['J1', 'J2', 'J3', 'Ana']);
    expect(renamePlayer(t, id(t, 'Ana'), 'J2')).toBe(t);
    const on = prepareRound(t, 1);
    expect(addPlayers(on, ['Tarde'])).toBe(on);
  });
  it('retirarse conserva los puntos y lo saca de las mesas en preparación', () => {
    let t = prepareRound(playAll(begin(make(8))), 3, last);
    const p = currentRound(t)!.tables[0].playerIds[0];
    t = dropPlayer(t, p);
    expect(currentRound(t)!.tables[0].playerIds).not.toContain(p);
    expect(active(t)).toHaveLength(7);
    expect(standings(t).find((s) => s.player.id === p)!.points).toBe(5);
    t = restorePlayer(t, p);
    expect(currentRound(t)!.tables.flatMap((x) => x.playerIds)).toContain(p);
  });
});

describe('puntos', () => {
  it('reglas por defecto: combo 5 y 2, 2, 2; en mesa de 3 el último recibe 1', () => {
    expect(tablePoints(DEFAULT_RULES, { a: 1, b: 2, c: 2, d: 2 })).toEqual({ a: 5, b: 2, c: 2, d: 2 });
    expect(tablePoints(DEFAULT_RULES, { a: 1, b: 2, c: 3 })).toEqual({ a: 5, b: 2, c: 1 });
    expect(tablePoints(DEFAULT_RULES, { a: 1, b: 2, c: 2, d: 4 })).toEqual({ a: 5, b: 2, c: 2, d: 0 });
  });
  it('repartir entre empatados', () => {
    expect(tablePoints({ ...DEFAULT_RULES, ties: 'split' }, { a: 1, b: 2, c: 2, d: 4 })).toEqual({ a: 5, b: 1.5, c: 1.5, d: 0 });
  });
  it('normaliza los puestos', () => {
    expect(normalizePlaces({ a: 1, b: 3, c: 3, d: 4 })).toEqual({ a: 1, b: 2, c: 2, d: 4 });
  });
  it('un resultado incompleto no se guarda, y corregirlo recalcula la tabla', () => {
    let t = begin(make(3));
    const x = currentRound(t)!.tables[0];
    const [a, b, c] = x.playerIds;
    expect(currentRound(setResult(t, 0, x.id, { [a]: 1 }))!.tables[0].places).toBeNull();
    expect(prepareRound(t, 9)).toBe(t);
    t = setResult(t, 0, x.id, { [a]: 1, [b]: 2, [c]: 3 });
    expect(roundDone(currentRound(t))).toBe(true);
    t = setResult(t, 0, x.id, { [a]: 3, [b]: 2, [c]: 1 });
    expect(standings(t)[0].player.id).toBe(c);
  });
  it('igualdad en la tabla', () => {
    // Dos mesas iguales: los ganadores comparten el 1.º y el siguiente es 3.º.
    const t = playAll(begin(make(8)));
    expect(standings(t).map((s) => s.place)).toEqual([1, 1, 3, 3, 5, 5, 7, 7]);
    // Mismos puntos con distinto número de primeros lugares.
    let u = make(4, { points: [2, 1, 0, 0] });
    for (const order of [['J1', 'J2', 'J3', 'J4'], ['J3', 'J2', 'J1', 'J4']]) {
      u = begin(u);
      const x = currentRound(u)!.tables[0];
      u = setResult(u, u.rounds.length - 1, x.id, Object.fromEntries(order.map((n, i) => [id(u, n), i + 1])));
    }
    expect(standings(u).map((s) => s.place)).toEqual([1, 1, 1, 4]);
    const w = { ...u, rules: { ...u.rules, tiebreak: 'wins' as const } };
    expect(standings(w).map((s) => [s.player.name, s.place])).toEqual([['J1', 1], ['J3', 1], ['J2', 3], ['J4', 4]]);
  });
});

describe('csv', () => {
  it('separador, comillas, decimales y fórmulas', () => {
    let t = addPlayers(createTournament('T', { ...DEFAULT_RULES, ties: 'split' }, 0), ['=1+1', 'Ana; "la 2"', 'Leo']);
    t = begin(t);
    const x = currentRound(t)!.tables[0];
    t = setResult(t, 0, x.id, { [id(t, 'Leo')]: 1, [id(t, '=1+1')]: 2, [id(t, 'Ana; "la 2"')]: 2 });
    const csv = resultsCsv(t, ';');
    expect(csv.startsWith('\uFEFFTorneo;Ronda;Mesa;Jugador;Puesto;Puntos\r\n')).toBe(true);
    expect(csv).toContain(";'=1+1;2;1,5");
    expect(csv).toContain('"Ana; ""la 2"""');
    expect(standingsCsv(t, ',').split('\r\n')).toHaveLength(5);
  });
});
