import { describe, expect, it } from 'vitest';
import { crossedAlert, elapsedNow, formatClock, formatDuration, isPaused, playerClockNow, settle, tapClock, barFraction } from './clock';
import { createGame } from './game';
import { DEFAULT_SETTINGS, type GameSettings } from './types';

const seats = ['A', 'B', 'C', 'D'].map((n, i) => ({ name: n, color: `#00000${i}` }));
const mk = (s: Partial<GameSettings> = {}) => createGame({ ...DEFAULT_SETTINGS, ...s }, seats, 0);
const MIN = 60_000;

describe('reloj · regla principal', () => {
  it('al empezar no corre ningún reloj', () => {
    const g = mk();
    expect(g.runningPlayerId).toBeNull();
    expect(isPaused(g)).toBe(true);
  });

  it('tocar A corre A; tocar A otra vez pausa; tocar B pasa a B', () => {
    let g = mk();
    const [a, b] = g.players;
    g = tapClock(g, a.id, 1000);
    expect(g.runningPlayerId).toBe(a.id);
    g = tapClock(g, a.id, 11_000);
    expect(g.runningPlayerId).toBeNull();
    expect(g.players[0].clockMs).toBe(20 * MIN - 10_000);
    g = tapClock(g, a.id, 20_000);
    g = tapClock(g, b.id, 25_000);
    expect(g.runningPlayerId).toBe(b.id);
    expect(g.players[0].clockMs).toBe(20 * MIN - 15_000);
  });

  it('nunca corren dos relojes y la duración solo avanza mientras corre alguno', () => {
    let g = mk();
    const [a, b] = g.players;
    g = tapClock(g, a.id, 0);
    g = tapClock(g, b.id, 5000);
    expect(playerClockNow(g, g.players[0], 9000)).toBe(20 * MIN - 5000);
    expect(playerClockNow(g, g.players[1], 9000)).toBe(20 * MIN - 4000);
    g = tapClock(g, b.id, 10_000);
    expect(elapsedNow(g, 50_000)).toBe(10_000);
  });

  it('calcula con timestamps (sobrevive a recargas)', () => {
    let g = mk();
    const a = g.players[0];
    g = tapClock(g, a.id, 1_000);
    const reloaded = JSON.parse(JSON.stringify(g));
    expect(playerClockNow(reloaded, reloaded.players[0], 61_000)).toBe(20 * MIN - 60_000);
    expect(elapsedNow(reloaded, 61_000)).toBe(60_000);
    const s = settle(reloaded, 61_000);
    expect(s.players[0].clockMs).toBe(20 * MIN - 60_000);
    expect(s.runningSince).toBe(61_000);
  });
});

describe('reloj · banco', () => {
  it('no da bono al pasar de A a B', () => {
    let g = mk();
    const [a, b] = g.players;
    g = tapClock(g, a.id, 0);
    g = tapClock(g, b.id, 10_000);
    expect(g.players[0].clockMs).toBe(20 * MIN - 10_000);
    expect(g.players[1].clockMs).toBe(20 * MIN);
    g = tapClock(g, a.id, 20_000); // vuelve a A: sigue donde estaba
    expect(g.players[0].clockMs).toBe(20 * MIN - 10_000);
    expect(g.players[1].clockMs).toBe(20 * MIN - 10_000);
  });

  it('sigue en negativo', () => {
    let g = mk({ bankMinutes: 5 });
    g = tapClock(g, g.players[0].id, 0);
    expect(playerClockNow(g, g.players[0], 5 * MIN + 12_000)).toBe(-12_000);
    expect(formatClock(-12_000)).toBe('-0:12');
  });
});

describe('reloj · por turno', () => {
  it('reinicia al pasar a otro y continúa al reanudar el mismo', () => {
    let g = mk({ clockMode: 'perTurn', perTurnMinutes: 3 });
    const [a, b] = g.players;
    expect(g.players[0].clockMs).toBe(3 * MIN);
    g = tapClock(g, a.id, 0);
    g = tapClock(g, a.id, 60_000);
    expect(g.players[0].clockMs).toBe(2 * MIN);
    g = tapClock(g, a.id, 70_000);
    g = tapClock(g, b.id, 80_000);
    expect(g.players[0].clockMs).toBe(2 * MIN - 10_000);
    expect(g.players[1].clockMs).toBe(3 * MIN);
    g = tapClock(g, a.id, 140_000); // vuelve a A: reinicia
    expect(g.players[0].clockMs).toBe(3 * MIN);
    expect(g.players[1].clockMs).toBe(2 * MIN);
  });
});

describe('reloj · sin reloj', () => {
  it('tocar no hace nada y la duración corre desde el inicio', () => {
    let g = createGame({ ...DEFAULT_SETTINGS, clockMode: 'none' }, seats, 1000);
    const g2 = tapClock(g, g.players[0].id, 2000);
    expect(g2).toBe(g);
    expect(isPaused(g)).toBe(false);
    expect(elapsedNow(g, 61_000)).toBe(60_000);
  });
});

describe('formato', () => {
  it('m:ss, h:mm:ss y negativo', () => {
    expect(formatClock(20 * MIN)).toBe('20:00');
    expect(formatClock(4 * MIN + 22_000)).toBe('4:22');
    expect(formatClock(3_600_000 + 65_000)).toBe('1:01:05');
    expect(formatClock(500)).toBe('0:01');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-500)).toBe('0:00');
    expect(formatClock(-61_000)).toBe('-1:01');
    expect(formatDuration(4_362_000)).toBe('1:12:42');
  });
  it('barra entre 0 y 1', () => {
    expect(barFraction(-1, 100)).toBe(0);
    expect(barFraction(50, 100)).toBe(0.5);
    expect(barFraction(150, 100)).toBe(1);
  });
});

describe('avisos', () => {
  it('una vez al quedar 1 minuto y otra al llegar a 0', () => {
    expect(crossedAlert(60_100, 59_900)).toBe('minute');
    expect(crossedAlert(59_900, 59_600)).toBeNull();
    expect(crossedAlert(60_000, 59_900)).toBeNull();
    expect(crossedAlert(100, -150)).toBe('zero');
    expect(crossedAlert(-150, -400)).toBeNull();
    expect(crossedAlert(120_000, -5)).toBe('zero');
  });
});
