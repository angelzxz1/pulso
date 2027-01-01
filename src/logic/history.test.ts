import { describe, expect, it } from 'vitest';
import { tapClock } from './clock';
import { adjustCommanderDamage, adjustCounter, adjustLife, isOut, setOut } from './counters';
import { createGame, upgradeGame } from './game';
import { changeMarker, changePlayer, changeRound, finishGame, undoLast, type UndoEntry } from './history';
import { shakeDetector } from './shake';
import { DEFAULT_SETTINGS, type Game, type Player } from './types';

const seats = ['A', 'B', 'C', 'D'].map((name, i) => ({ name, color: `#00000${i}` }));
const mk = () => createGame(DEFAULT_SETTINGS, seats, 0);

/** Mesa mínima: aplica cambios guardando la pila de deshacer. */
function table(g = mk()) {
  const st: { game: Game; undo: UndoEntry[] } = { game: g, undo: [] };
  return {
    st,
    p: (i: number) => st.game.players[i],
    change: (i: number, fn: (p: Player) => Player, now: number) => Object.assign(st, changePlayer(st.game, st.undo, st.game.players[i].id, fn, now)),
    tap: (i: number, now = 0) => (st.game = tapClock(st.game, st.game.players[i].id, now)),
    undo: () => {
      const r = undoLast(st.game, st.undo);
      if (r) Object.assign(st, { game: r.game, undo: r.undo });
      return r?.label;
    },
  };
}
const life = (d: number) => (p: Player) => adjustLife(p, d);

describe('deshacer e historial de vida', () => {
  it('los toques seguidos son un solo cambio; el siguiente es otro', () => {
    const t = table();
    t.change(0, life(-1), 0);
    t.change(0, life(-1), 500);
    t.change(0, life(-1), 1000);
    t.change(0, life(-5), 9000);
    expect(t.p(0).log.map((e) => [e.from, e.to])).toEqual([[40, 37], [37, 32]]);
    expect(t.undo()).toBe('A, −5 de vida');
    expect(t.p(0).life).toBe(37);
    expect(t.undo()).toBe('A, −3 de vida');
    expect(t.p(0)).toMatchObject({ life: 40, log: [] });
    expect(t.undo()).toBeUndefined();
  });

  it('deshacer el daño de comandante devuelve también la vida; el historial dice de quién fue', () => {
    const t = table();
    const b = t.p(1).id;
    t.change(0, life(-3), 0);
    t.change(0, (p) => adjustCommanderDamage(p, b, 6), 100);
    expect(t.p(0).log).toMatchObject([{ from: 40, to: 37 }, { from: 37, to: 31, by: b }]);
    expect(t.undo()).toBe('A, +6 de comandante de B');
    expect(t.p(0)).toMatchObject({ life: 37, commanderDamage: { [b]: 0 } });
  });

  it('+1 y −1 seguidos no dejan nada; un contador en su límite tampoco', () => {
    const t = table();
    t.change(0, life(1), 0);
    t.change(0, life(-1), 100);
    t.change(0, (p) => adjustCounter(p, 'poison', -1), 5000);
    expect(t.st.undo).toEqual([]);
    expect(t.p(0).log).toEqual([]);
  });

  it('no toca el tiempo de los relojes', () => {
    const t = table();
    t.tap(0, 0);
    t.change(0, life(-5), 1000);
    t.tap(0, 10_000);
    t.undo();
    expect(t.p(0)).toMatchObject({ life: 40, usedMs: 10_000, clockMs: 20 * 60_000 - 10_000 });
  });

  it('marcas y ronda también se deshacen', () => {
    const g = mk();
    const m = changeMarker(g, [], 'monarch', g.players[2].id, 0);
    expect(m.game.monarch).toBe(g.players[2].id);
    const r = changeRound(m.game, m.undo, 1, 0);
    expect(r.game.round).toBe(2);
    const u1 = undoLast(r.game, r.undo)!;
    const u2 = undoLast(u1.game, u1.undo)!;
    expect(u2.game).toMatchObject({ round: 1, monarch: null });
    expect(changeRound(g, [], -1, 0).undo).toEqual([]);
  });
});

describe('eliminados', () => {
  it('vida 0, veneno 10 y 21 de un mismo comandante', () => {
    const p = mk().players[0];
    expect(isOut(p)).toBe(false);
    expect(isOut({ ...p, life: 0 })).toBe(true);
    expect(isOut({ ...p, poison: 10 })).toBe(true);
    expect(isOut({ ...p, commanderDamage: { x: 20, y: 20 } })).toBe(false);
    expect(isOut({ ...p, commanderDamage: { x: 21 } })).toBe(true);
  });
  it('a mano: rendirse, o seguir con vida negativa', () => {
    const p = mk().players[0];
    expect(isOut(setOut(p, true))).toBe(true);
    expect(setOut(setOut(p, true), false).outOverride).toBeUndefined();
    expect(isOut(setOut({ ...p, life: -3 }, false))).toBe(false);
  });
  it('al morir se para su reloj, no se puede volver a correr y deshacer lo revive', () => {
    const t = table();
    t.tap(0, 0);
    t.change(0, life(-40), 5000);
    expect(t.st.game).toMatchObject({ runningPlayerId: null, elapsedMs: 5000 });
    t.tap(0, 6000);
    expect(t.st.game.runningPlayerId).toBeNull();
    t.undo();
    t.tap(0, 7000);
    expect(t.st.game.runningPlayerId).toBe(t.p(0).id);
  });
  it('cuando queda uno, se para el reloj que corría', () => {
    const t = table();
    t.tap(0, 0);
    [1, 2].forEach((i) => t.change(i, life(-40), 1000));
    expect(t.st.game.runningPlayerId).toBe(t.p(0).id);
    t.change(3, life(-40), 2000);
    expect(t.st.game.runningPlayerId).toBeNull();
  });
});

describe('turnos y rondas', () => {
  const at = (g: Game) => [g.turn, g.round];
  it('cuenta al pasar al siguiente; la ronda sube al volver a quien empezó', () => {
    const t = table();
    t.tap(1);
    expect(at(t.st.game)).toEqual([1, 1]);
    [2, 3, 0].forEach((i) => t.tap(i));
    expect(at(t.st.game)).toEqual([4, 1]);
    t.tap(1);
    expect(at(t.st.game)).toEqual([5, 2]);
  });
  it('responder en el turno ajeno o pausar no cuenta', () => {
    const t = table();
    [0, 2, 0, 0, 0, 3, 0].forEach((i) => t.tap(i));
    expect(at(t.st.game)).toEqual([1, 1]);
    t.tap(1);
    expect(at(t.st.game)).toEqual([2, 1]);
  });
  it('salta a los eliminados, también a quien empezó', () => {
    const t = table();
    [0, 1, 2, 3].forEach((i) => t.tap(i));
    t.change(0, life(-40), 0);
    t.tap(1);
    expect(at(t.st.game)).toEqual([5, 2]);
  });
});

describe('partidas guardadas', () => {
  it('guarda ganador, duración y tiempo usado, también el tramo que corre', () => {
    const t = table();
    t.tap(0, 0);
    t.tap(1, 4000);
    const f = finishGame(t.st.game, t.p(1).id, 10_000);
    expect(f).toMatchObject({ winnerId: t.p(1).id, durationMs: 10_000, rounds: 1 });
    expect(f.players.map((p) => p.usedMs)).toEqual([4000, 6000, 0, 0]);
  });
  it('por turno: el tiempo usado no se reinicia con el reloj', () => {
    const t = table(createGame({ ...DEFAULT_SETTINGS, clockMode: 'perTurn', playerCount: 2 }, seats, 0));
    [0, 1, 0, 1].forEach((i, k) => t.tap(i, k * 1000));
    expect(t.p(0).usedMs).toBe(2000);
  });
  it('completa una partida guardada por la versión anterior', () => {
    const { log: _l, usedMs: _u, ...old } = mk().players[0];
    const g = upgradeGame({ id: 'x', settings: DEFAULT_SETTINGS, players: [old] } as unknown as Game);
    expect(g).toMatchObject({ round: 1, monarch: null, players: [{ log: [], usedMs: 0 }] });
  });
});

describe('sacudir', () => {
  it('hacen falta tres sacudones seguidos, y luego descansa', () => {
    const d = shakeDetector();
    expect([0, 100, 200].map((t) => d(30, 0, 0, t))).toEqual([false, false, true]);
    expect([300, 400, 500].map((t) => d(30, 0, 0, t))).toEqual([false, false, false]);
  });
  it('ni quieto, ni un golpe suelto', () => {
    const d = shakeDetector();
    expect(d(0, 0, 9.8, 0)).toBe(false);
    expect([1000, 1010, 1020, 5000, 9000].some((t) => d(30, 0, 0, t))).toBe(false);
  });
});
